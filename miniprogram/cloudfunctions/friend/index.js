/**
 * 同行旅行助手 · 好友系统云函数（微信云开发）
 * ============================================================
 * 设计要点：
 *   1. 单一云函数 + action 分发：用户只需上传这一个云函数，降低部署门槛。
 *   2. 身份来自 cloud.getWXContext().OPENID（微信官方，用户无法伪造）。
 *      —— 这正是"微信好友点开分享卡片、确认后自动成为好友"能安全落地的关键。
 *   3. 三集合模型：
 *        tx_profiles     用户档案（openid -> 同行号 code / 昵称 / 头像）
 *        tx_requests     好友申请（from -> to，pending/accepted/rejected）
 *        tx_friendships  好友关系（双向各一条：owner -> friend）
 *   4. 幂等：重复加好友、重复一键加入都不会产生脏数据。
 *
 * 调用约定（前端 utils/cloud-api.js）：
 *   wx.cloud.callFunction({ name: 'friend', data: { action: '...', ... } })
 *
 * 返回统一结构：{ ok: boolean, data?: any, msg?: string }
 */
const cloud = require('wx-server-sdk');

// 使用调用方当前云环境（小程序只需一个云环境，无需写死 env id）
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;

const C_PROFILE = 'tx_profiles';
const C_REQUEST = 'tx_requests';
const C_FRIEND = 'tx_friendships';

/** 统一返回 */
function ok(data) { return { ok: true, data: data || null }; }
function fail(msg) { return { ok: false, msg: msg || '操作失败' }; }

/**
 * 确保三个集合存在。首次部署云环境时集合为空，createCollection 可避免
 * "collection not exists" 报错；已存在时会抛错，捕获后忽略即可。
 */
async function ensureCollections() {
  for (const name of [C_PROFILE, C_REQUEST, C_FRIEND]) {
    try {
      await db.createCollection(name);
    } catch (e) {
      // -501001 / already exists 都视为已存在，忽略
    }
  }
}

/** 生成同行号：8 位大小写不敏感字符，形如 AB2C-4D5E（去掉易混淆的 O/0/I/1） */
function genCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 8; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s.slice(0, 4) + '-' + s.slice(4);
}

/** 生成一个未被占用的同行号（最多重试 8 次） */
async function genUniqueCode() {
  for (let i = 0; i < 8; i++) {
    const code = genCode();
    const r = await db.collection(C_PROFILE).where({ code }).count();
    if (r.total === 0) return code;
  }
  // 极端兜底：追加时间戳尾数
  return genCode().slice(0, 5) + String(Date.now()).slice(-3);
}

/** 按 openid 取档案，不存在返回 null */
async function getProfileByOpenid(openid) {
  const r = await db.collection(C_PROFILE).where({ _openid: openid }).limit(1).get();
  return r.data && r.data[0] ? r.data[0] : null;
}

/** 按同行号取档案，不存在返回 null */
async function getProfileByCode(code) {
  if (!code) return null;
  const r = await db.collection(C_PROFILE).where({ code: String(code).trim().toUpperCase() }).limit(1).get();
  return r.data && r.data[0] ? r.data[0] : null;
}

/** 确保当前用户有档案（登录时建档，返回档案） */
async function ensureProfile(openid, name, emoji) {
  let p = await getProfileByOpenid(openid);
  if (!p) {
    const code = await genUniqueCode();
    const doc = {
      _openid: openid,
      code,
      name: String(name || '旅行者').slice(0, 12),
      emoji: emoji || '🧳',
      createdAt: db.serverDate(),
    };
    const add = await db.collection(C_PROFILE).add({ data: doc });
    p = Object.assign({ _id: add._id }, doc);
  } else if (name || emoji) {
    // 允许更新昵称/头像
    const patch = {};
    if (name) patch.name = String(name).slice(0, 12);
    if (emoji) patch.emoji = emoji;
    await db.collection(C_PROFILE).doc(p._id).update({ data: patch });
    p = Object.assign(p, patch);
  }
  return p;
}

/** 判断两个 openid 是否已是好友（任一条存在即视为好友） */
async function isFriend(a, b) {
  const r = await db.collection(C_FRIEND).where({
    owner: a, friendOpenid: b,
  }).count();
  return r.total > 0;
}

/** 双向写入好友关系（幂等） */
async function addFriendBoth(a, b) {
  for (const pair of [[a, b], [b, a]]) {
    const [owner, friendOpenid] = pair;
    const exist = await db.collection(C_FRIEND).where({ owner, friendOpenid }).count();
    if (exist.total > 0) continue;
    const friend = await getProfileByOpenid(friendOpenid);
    await db.collection(C_FRIEND).add({
      data: {
        owner,
        friendOpenid,
        friendCode: friend ? friend.code : '',
        friendName: friend ? friend.name : '旅行者',
        friendEmoji: friend ? friend.emoji : '🧳',
        createdAt: db.serverDate(),
      },
    });
  }
}

/** 清理两人之间所有 pending 申请（加好友成功后调用） */
async function clearPending(a, b) {
  await db.collection(C_REQUEST).where({
    fromOpenid: _.in([a, b]),
    toOpenid: _.in([a, b]),
    status: 'pending',
  }).update({ data: { status: 'accepted', handledAt: db.serverDate() } }).catch(() => {});
}

/** 好友列表（按 owner 查双向关系中的自己那一侧） */
async function listFriends(openid) {
  const r = await db.collection(C_FRIEND).where({ owner: openid }).orderBy('createdAt', 'desc').limit(100).get();
  return (r.data || []).map(function (f) {
    return {
      id: f._id,
      openid: f.friendOpenid,   // 删除好友需要
      code: f.friendCode,
      name: f.friendName,
      emoji: f.friendEmoji,
      createAt: f.createdAt,
    };
  });
}

/** 收到的申请（to = 我，pending） */
async function listIncoming(openid) {
  const r = await db.collection(C_REQUEST)
    .where({ toOpenid: openid, status: 'pending' })
    .orderBy('createdAt', 'desc').limit(100).get();
  return (r.data || []).map(function (q) {
    return {
      id: q._id,
      fromCode: q.fromCode,
      fromName: q.fromName,
      fromOpenid: q.fromOpenid,
      createAt: q.createdAt,
    };
  });
}

/** 发出的申请（from = 我，pending） */
async function listOutgoing(openid) {
  const r = await db.collection(C_REQUEST)
    .where({ fromOpenid: openid, status: 'pending' })
    .orderBy('createdAt', 'desc').limit(100).get();
  return (r.data || []).map(function (q) {
    return {
      id: q._id,
      toCode: q.toCode,
      createAt: q.createdAt,
    };
  });
}

/**
 * 云函数主入口
 */
exports.main = async (event, context) => {
  const wxCtx = cloud.getWXContext();
  const openid = wxCtx.OPENID;
  if (!openid) return fail('无法获取微信身份，请在微信内打开');

  const action = event.action || '';
  // 建档类操作需要确保集合存在
  if (action === 'login' || action === 'ensure') {
    await ensureCollections();
  }

  try {
    switch (action) {
      /** 登录/建档：返回我的 openid、同行号、昵称 */
      case 'login': {
        const p = await ensureProfile(openid, event.name, event.emoji);
        return ok({ openid, code: p.code, name: p.name, emoji: p.emoji });
      }

      /** 更新我的昵称/头像 */
      case 'ensure': {
        const p = await ensureProfile(openid, event.name, event.emoji);
        return ok({ openid, code: p.code, name: p.name, emoji: p.emoji });
      }

      /** 发送好友申请：输入对方同行号 */
      case 'send': {
        const code = String(event.code || '').trim().toUpperCase();
        if (!code) return fail('请输入对方同行号');
        const me = await ensureProfile(openid, event.name, event.emoji);
        const target = await getProfileByCode(code);
        if (!target) return fail('没有找到这个同行号，请核对后再试');
        if (target._openid === openid) return fail('不能加自己为好友');
        if (await isFriend(openid, target._openid)) return fail('你们已经是好友了');

        // 幂等：已存在我发出的 pending 申请则不重复创建
        const dup = await db.collection(C_REQUEST).where({
          fromOpenid: openid, toOpenid: target._openid, status: 'pending',
        }).count();
        if (dup.total > 0) return ok({ already: true });

        await db.collection(C_REQUEST).add({
          data: {
            fromOpenid: openid,
            fromCode: me.code,
            fromName: me.name,
            toOpenid: target._openid,
            toCode: target.code,
            status: 'pending',
            createdAt: db.serverDate(),
          },
        });
        return ok({ toCode: target.code, toName: target.name });
      }

      /** 同意/拒绝申请 */
      case 'respond': {
        const id = event.id;
        const accept = !!event.accept;
        if (!id) return fail('缺少申请编号');
        const r = await db.collection(C_REQUEST).where({ _id: id, toOpenid: openid, status: 'pending' }).limit(1).get();
        if (!(r.data && r.data[0])) return fail('申请不存在或已处理');
        const q = r.data[0];

        await db.collection(C_REQUEST).doc(q._id).update({
          data: { status: accept ? 'accepted' : 'rejected', handledAt: db.serverDate() },
        });

        if (accept) {
          await addFriendBoth(openid, q.fromOpenid);
          await clearPending(openid, q.fromOpenid);
        }
        return ok({ accepted: accept });
      }

      /** 一键成为好友：由分享卡片邀请方 code 触发（对方点开后确认） */
      case 'joinByInvite': {
        const code = String(event.code || '').trim().toUpperCase();
        if (!code) return fail('邀请码无效');
        const me = await ensureProfile(openid, event.name, event.emoji);
        const inviter = await getProfileByCode(code);
        if (!inviter) return fail('邀请人不存在或邀请已过期');
        if (inviter._openid === openid) return fail('不能加自己为好友');

        await addFriendBoth(openid, inviter._openid);
        await clearPending(openid, inviter._openid);
        return ok({ friendCode: inviter.code, friendName: inviter.name, myCode: me.code });
      }

      /** 好友列表 */
      case 'list': {
        const data = await listFriends(openid);
        return ok({ list: data });
      }

      /** 收到的申请 */
      case 'incoming': {
        const data = await listIncoming(openid);
        return ok({ list: data });
      }

      /** 发出的申请 */
      case 'outgoing': {
        const data = await listOutgoing(openid);
        return ok({ list: data });
      }

      /** 删除好友（删除双向关系） */
      case 'remove': {
        const friendOpenid = event.friendOpenid;
        if (!friendOpenid) return fail('缺少好友标识');
        await db.collection(C_FRIEND).where({
          owner: openid, friendOpenid,
        }).remove();
        await db.collection(C_FRIEND).where({
          owner: friendOpenid, friendOpenid: openid,
        }).remove();
        return ok({});
      }

      /** 一次性拉取好友页所需全部数据，减少调用次数 */
      case 'dashboard': {
        const me = await ensureProfile(openid, event.name, event.emoji);
        const [friends, incoming, outgoing] = await Promise.all([
          listFriends(openid), listIncoming(openid), listOutgoing(openid),
        ]);
        return ok({
          openid,
          code: me.code,
          name: me.name,
          emoji: me.emoji,
          friends,
          incoming,
          outgoing,
        });
      }

      default:
        return fail('未知操作：' + action);
    }
  } catch (e) {
    return fail('云函数异常：' + (e && e.message ? e.message : String(e)));
  }
};
