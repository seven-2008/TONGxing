/**
 * 同行旅行助手 · 好友群聊云函数（微信云开发）
 * ============================================================
 * 定位：在「真好友」基础上提供群聊能力，与 friend / trip / codoc 云函数并列，
 *       不改动原有好友、协同行程、共同编辑任何逻辑。
 *
 * 两个新集合（权限均设为「所有用户不可读写」，全部读写经本云函数）：
 *   tx_groups      群聊主体：{ _id, name, owner, members:[{openid,name,emoji}], seq, lastMsg }
 *   tx_group_msgs  消息流水：{ _id, groupId, seq, sender, senderName, senderEmoji,
 *                            type:'text'|'image'|'voice', text, fileID, duration, createdAt }
 *
 * 关键设计：
 *   1. 身份来自 cloud.getWXContext().OPENID，客户端无法伪造发送者。
 *   2. 建群/拉人只允许从「我的好友」中选择（查 tx_friendships），杜绝陌生人骚扰。
 *   3. seq 由云函数事务内对群文档原子自增，保证消息全局严格递增；
 *      客户端按 seq 增量轮询（3 秒），天然去重、不丢消息。
 *   4. 图片与语音二进制走 wx.cloud.uploadFile 云存储，数据库只存 fileID；
 *      云函数校验 fileID 必须为 cloud:// 前缀。
 *   5. 消息类型支持 text / image / voice，对应微信聊天的文字、图片、语音输入。
 *
 * 调用约定（前端 utils/chat-api.js）：
 *   wx.cloud.callFunction({ name: 'chat', data: { action: '...', ... } })
 * 返回统一结构：{ ok: boolean, data?: any, msg?: string }
 */
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;

const C_GROUP = 'tx_groups';
const C_MSG = 'tx_group_msgs';
const C_FRIEND = 'tx_friendships';
const C_PROFILE = 'tx_profiles';

const MAX_MEMBERS = 20;   // 单群人数上限（含群主）
const MAX_TEXT = 500;     // 单条文字消息长度上限
const MAX_BATCH = 100;    // 单次拉取消息上限

/** 统一返回 */
function ok(data) { return { ok: true, data: data || null }; }
function fail(msg) { return { ok: false, msg: msg || '操作失败' }; }

/** 确保集合存在（首次部署自动建，已存在忽略） */
async function ensureCollections() {
  for (const name of [C_GROUP, C_MSG]) {
    try {
      await db.createCollection(name);
    } catch (e) {
      // -501001 / already exists 视为已存在
    }
  }
}

/** 按 openid 取档案，失败回退默认值 */
async function profileOf(openid) {
  try {
    const r = await db.collection(C_PROFILE).where({ _openid: openid }).limit(1).get();
    const p = r.data && r.data[0];
    return { name: (p && p.name) || '旅行者', emoji: (p && p.emoji) || '🧳' };
  } catch (e) {
    return { name: '旅行者', emoji: '🧳' };
  }
}

/** 是否好友（查双向关系中的自己这一侧） */
async function isFriend(owner, friendOpenid) {
  const r = await db.collection(C_FRIEND).where({ owner, friendOpenid }).count();
  return r.total > 0;
}

/** 取群文档，不存在返回 null */
async function getGroup(id) {
  if (!id) return null;
  try {
    const r = await db.collection(C_GROUP).doc(id).get();
    return r.data || null;
  } catch (e) {
    return null;
  }
}

/** 是否群成员 */
function isMember(group, openid) {
  return !!(group && Array.isArray(group.members) &&
    group.members.some(function (m) { return m.openid === openid; }));
}

/** 是否群主 */
function isOwner(group, openid) {
  return !!(group && group.owner === openid);
}

/** 清洗并去重 openid 列表 */
function cleanOpenids(list) {
  const seen = {};
  const out = [];
  (Array.isArray(list) ? list : []).forEach(function (x) {
    const o = String(x || '').trim();
    if (o && !seen[o]) {
      seen[o] = 1;
      out.push(o);
    }
  });
  return out;
}

/** 组装群列表视图（供前端直接渲染） */
function toGroupView(group, openid) {
  const members = group.members || [];
  const last = group.lastMsg || null;
  return {
    id: group._id,
    name: group.name || '同行群聊',
    owner: group.owner,
    isOwner: group.owner === openid,
    members: members,
    memberCount: members.length,
    emojis: members.slice(0, 4).map(function (m) { return m.emoji || '🧳'; }),
    seq: Number(group.seq || 0),
    lastMsg: last,
    createdAt: group.createdAt,
    updatedAt: group.updatedAt,
  };
}

/** 组装单条消息视图（合并 _mine，避免 WXML 动态判断） */
function toMsgView(msg, openid) {
  return {
    id: msg._id,
    groupId: msg.groupId,
    seq: Number(msg.seq || 0),
    sender: msg.sender,
    senderName: msg.senderName || '旅行者',
    senderEmoji: msg.senderEmoji || '🧳',
    _mine: msg.sender === openid,
    type: msg.type || 'text',
    text: msg.text || '',
    fileID: msg.fileID || '',
    duration: Number(msg.duration || 0),
    createdAt: msg.createdAt,
    _time: formatTime(msg.createdAt),
  };
}

/** 格式化 HH:mm（兼容 Date 与 ISO 字符串） */
function formatTime(v) {
  const d = v instanceof Date ? v : new Date(v);
  if (isNaN(d.getTime())) return '';
  const p = function (n) { return String(n).padStart(2, '0'); };
  return p(d.getHours()) + ':' + p(d.getMinutes());
}

/**
 * 云函数主入口
 */
exports.main = async (event, context) => {
  const wxCtx = cloud.getWXContext();
  const openid = wxCtx.OPENID;
  if (!openid) return fail('无法获取微信身份，请在微信内打开');

  const action = event.action || '';
  if (action === 'dashboard' || action === 'create') await ensureCollections();

  try {
    switch (action) {
      /** 一次拉全部群聊列表（进入群聊页调用） */
      case 'dashboard': {
        const r = await db.collection(C_GROUP)
          .where({ 'members.openid': openid })
          .orderBy('updatedAt', 'desc')
          .limit(50)
          .get();
        const groups = (r.data || []).map(function (g) { return toGroupView(g, openid); });
        return ok({ groups: groups });
      }

      /** 创建群聊：只能从我的好友中选人 */
      case 'create': {
        const name = String(event.name || '').trim().slice(0, 20) || '同行群聊';
        const picked = cleanOpenids(event.memberOpenids).filter(function (o) { return o !== openid; });
        if (picked.length === 0) return fail('请至少选择一位好友建群');
        if (picked.length + 1 > MAX_MEMBERS) return fail('单群最多 ' + MAX_MEMBERS + ' 人');

        // 校验每个被邀请者都是当前用户的好友
        for (const o of picked) {
          if (!(await isFriend(openid, o))) return fail('只能邀请自己的好友入群');
        }
        const me = await profileOf(openid);
        const members = [{ openid: openid, name: me.name, emoji: me.emoji }];
        for (const o of picked) {
          const p = await profileOf(o);
          members.push({ openid: o, name: p.name, emoji: p.emoji });
        }
        const now = new Date();
        const add = await db.collection(C_GROUP).add({
          data: {
            name: name,
            owner: openid,
            members: members,
            seq: 0,
            lastMsg: null,
            createdAt: now,
            updatedAt: now,
          },
        });
        return ok({ groupId: add._id, name: name, memberCount: members.length });
      }

      /** 拉好友进群：操作者须是群成员，且被邀者须是操作者的好友 */
      case 'invite': {
        const group = await getGroup(event.groupId);
        if (!group) return fail('群聊不存在或已解散');
        if (!isMember(group, openid)) return fail('你不是该群成员');
        const picked = cleanOpenids(event.memberOpenids).filter(function (o) { return o !== openid; });
        if (picked.length === 0) return fail('请选择要邀请的好友');
        const exist = (group.members || []).map(function (m) { return m.openid; });
        let added = 0;
        const members = (group.members || []).slice();
        for (const o of picked) {
          if (exist.indexOf(o) >= 0) continue;
          if (members.length >= MAX_MEMBERS) break;
          if (!(await isFriend(openid, o))) continue; // 静默跳过非好友，避免泄露好友关系
          const p = await profileOf(o);
          members.push({ openid: o, name: p.name, emoji: p.emoji });
          added += 1;
        }
        if (added === 0) return fail('没有可加入的好友（可能已是成员或不在好友列表）');
        await db.collection(C_GROUP).doc(group._id).update({
          data: { members: members, updatedAt: new Date() },
        });
        return ok({ added: added, memberCount: members.length });
      }

      /** 增量拉取消息：只返回 seq > afterSeq 的消息（升序） */
      case 'messages': {
        const group = await getGroup(event.groupId);
        if (!group) return fail('群聊不存在或已解散');
        if (!isMember(group, openid)) return fail('你不是该群成员');
        const after = Math.max(0, Number(event.afterSeq || 0));
        const limit = Math.min(MAX_BATCH, Math.max(1, Number(event.limit || 60)));
        const r = await db.collection(C_MSG)
          .where({ groupId: group._id, seq: _.gt(after) })
          .orderBy('seq', 'asc')
          .limit(limit)
          .get();
        const list = (r.data || []).map(function (m) { return toMsgView(m, openid); });
        return ok({
          messages: list,
          seq: Number(group.seq || 0),
          hasMore: list.length >= limit,
          group: toGroupView(group, openid),
        });
      }

      /** 发送消息：事务内分配严格递增 seq，保证顺序与不丢消息 */
      case 'send': {
        const groupId = String(event.groupId || '').trim();
        const type = String(event.type || 'text');
        if (!groupId) return fail('缺少群聊编号');
        if (['text', 'image', 'voice'].indexOf(type) === -1) return fail('不支持的消息类型');

        let text = '';
        let fileID = '';
        let duration = 0;
        if (type === 'text') {
          text = String(event.text || '').trim().slice(0, MAX_TEXT);
          if (!text) return fail('消息内容不能为空');
        } else {
          fileID = String(event.fileID || '').trim();
          if (fileID.indexOf('cloud://') !== 0) return fail('文件上传未完成，请重试');
          if (type === 'voice') {
            duration = Math.min(60000, Math.max(0, Math.round(Number(event.duration || 0))));
          }
        }

        const me = await profileOf(openid);
        const now = new Date();
        const preview = type === 'text' ? text : (type === 'image' ? '[图片]' : '[语音]');

        const sent = await db.runTransaction(async function (transaction) {
          const g = await transaction.collection(C_GROUP).doc(groupId).get();
          if (!g.data) throw new Error('群聊不存在或已解散');
          if (!isMember(g.data, openid)) throw new Error('你不是该群成员');
          const seq = Number(g.data.seq || 0) + 1;
          const doc = {
            groupId: groupId,
            seq: seq,
            sender: openid,
            senderName: me.name,
            senderEmoji: me.emoji,
            type: type,
            text: text,
            fileID: fileID,
            duration: duration,
            createdAt: now,
          };
          const add = await transaction.collection(C_MSG).add({ data: doc });
          await transaction.collection(C_GROUP).doc(groupId).update({
            data: {
              seq: seq,
              lastMsg: { text: preview, type: type, senderName: me.name, at: now },
              updatedAt: now,
            },
          });
          return Object.assign({ _id: add._id }, doc);
        });

        return ok({ message: toMsgView(sent, openid) });
      }

      /** 退出群聊（群主退出时自动转让；仅剩自己则解散） */
      case 'leave': {
        const group = await getGroup(event.groupId);
        if (!group) return fail('群聊不存在或已解散');
        if (!isMember(group, openid)) return fail('你不是该群成员');
        const members = (group.members || []).filter(function (m) { return m.openid !== openid; });
        if (members.length === 0) {
          await db.collection(C_MSG).where({ groupId: group._id }).remove().catch(function () {});
          await db.collection(C_GROUP).doc(group._id).remove();
          return ok({ dissolved: true });
        }
        const patch = { members: members, updatedAt: new Date() };
        if (group.owner === openid) {
          patch.owner = members[0].openid; // 群主转让给首位剩余成员
        }
        await db.collection(C_GROUP).doc(group._id).update({ data: patch });
        return ok({ dissolved: false, newOwner: patch.owner || '' });
      }

      /** 解散群聊（仅群主） */
      case 'dismiss': {
        const group = await getGroup(event.groupId);
        if (!group) return fail('群聊不存在或已解散');
        if (!isOwner(group, openid)) return fail('仅群主可以解散群聊');
        await db.collection(C_MSG).where({ groupId: group._id }).remove().catch(function () {});
        await db.collection(C_GROUP).doc(group._id).remove();
        return ok({});
      }

      default:
        return fail('未知操作：' + action);
    }
  } catch (e) {
    return fail('云函数异常：' + (e && e.message ? e.message : String(e)));
  }
};
