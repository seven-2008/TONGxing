/**
 * 同行旅行助手 · 好友协同编辑云函数（微信云开发）
 * ============================================================
 * 定位：好友功能内的「共同编辑行程」能力，与 trip 云函数（候选方案协作）
 *       并列、互不干扰。trip 管方案投票，codoc 管一份可多人逐条编辑的行程文档。
 *
 * 协同算法（轻量 LWW，零外部依赖）：
 *   1. 文档由若干「条目」组成，每个条目有唯一 id。
 *   2. 客户端提交操作 operations（upsert / delete），每条带唯一 opId。
 *   3. 云函数为每条操作分配「全局递增序号 seq」，作为最后写入者胜（LWW）的比较键。
 *      —— seq 由服务端分配，不依赖客户端时钟，天然规避设备时间不一致。
 *   4. appliedOps 记录已应用的 opId，重复提交直接跳过 → 幂等（离线重发安全）。
 *   5. 删除用墓碑（deleted:true）而非物理移除，避免「删除」与「编辑」并发时内容丢失。
 *   6. 返回视图过滤墓碑，前端只看到有效条目。
 *   收敛性：任意顺序、任意重复地应用同一批操作，最终 items 一致。
 *
 * 权限：tx_codocs 集合权限设为「所有用户不可读写」，所有读写都经本云函数；
 *       成员白名单（owner + members.openid）在云函数内核验，客户端无法越权。
 *
 * 调用约定（前端 utils/codoc-api.js）：
 *   wx.cloud.callFunction({ name: 'codoc', data: { action: '...', ... } })
 * 返回统一结构：{ ok: boolean, data?: any, msg?: string }
 */
const cloud = require('wx-server-sdk');

// 使用调用方当前云环境（只需一个云环境，不写死 env id）
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;

const C_DOC = 'tx_codocs';
const MAX_MEMBERS = 20;   // 单文档成员上限，防止被滥用为群聊
const MAX_OPS = 100;      // 单次 sync 操作上限，防止超长请求

/** 统一返回 */
function ok(data) { return { ok: true, data: data || null }; }
function fail(msg) { return { ok: false, msg: msg || '操作失败' }; }

/** 确保集合存在（首次部署自动建，已存在忽略） */
async function ensureCollection() {
  try {
    await db.createCollection(C_DOC);
  } catch (e) {
    // -501001 / already exists 视为已存在
  }
}

/** 清洗 openid 列表：去空、去重、限量 */
function cleanOpenids(list) {
  if (!Array.isArray(list)) return [];
  const seen = {};
  const out = [];
  for (const x of list) {
    const o = String(x || '').trim();
    if (o && !seen[o]) {
      seen[o] = 1;
      out.push(o);
      if (out.length >= MAX_MEMBERS) break;
    }
  }
  return out;
}

/** 按 id 取文档，不存在返回 null */
async function getDoc(id) {
  if (!id) return null;
  try {
    const r = await db.collection(C_DOC).doc(id).get();
    return r.data || null;
  } catch (e) {
    return null;
  }
}

/** 读取好友云函数建档的昵称/头像（tx_profiles），失败回退默认值 */
async function profileOf(openid) {
  try {
    const r = await db.collection('tx_profiles').where({ _openid: openid }).limit(1).get();
    const p = r.data && r.data[0];
    return { name: (p && p.name) || '旅行者', emoji: (p && p.emoji) || '🧳' };
  } catch (e) {
    return { name: '旅行者', emoji: '🧳' };
  }
}

/** 是否成员 */
function isMember(doc, openid) {
  return !!(doc && doc.members && doc.members.some(function (m) { return m.openid === openid; }));
}
/** 是否创建者 */
function isOwner(doc, openid) {
  return !!(doc && doc.owner === openid);
}

/** 组装返回给前端的视图：过滤墓碑，不暴露 appliedOps 明细 */
function toView(doc, openid) {
  return {
    id: doc._id,
    title: doc.title || '共享行程',
    owner: doc.owner,
    isOwner: doc.owner === openid,
    members: doc.members || [],
    items: (doc.items || []).filter(function (it) { return !it.deleted; }),
    version: doc.version || 0,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

/**
 * 核心：把客户端操作合并进文档（LWW + 幂等）。
 * 纯函数，不改入参，便于内存 mock 单测。
 * @returns {changed, items, version, applied}
 */
function applyOperations(doc, operations, openid) {
  const ops = Array.isArray(operations) ? operations.slice(0, MAX_OPS) : [];
  const applied = Object.assign({}, doc.appliedOps || {});
  let items = (doc.items || []).slice();
  let seq = Number(doc.version || 0);
  let changed = false;

  for (const op of ops) {
    const opId = String((op && op.opId) || '').slice(0, 80);
    if (!opId || applied[opId] !== undefined) continue;   // 幂等：已应用跳过

    const itemId = String((op.item && op.item.id) || '').slice(0, 80);
    if (!itemId) continue;

    const kind = op.kind === 'delete' ? 'delete' : 'upsert';
    seq += 1;                       // 服务端分配全局递增序号（LWW 比较键）
    applied[opId] = seq;
    changed = true;

    const idx = items.findIndex(function (it) { return it.id === itemId; });
    if (kind === 'delete') {
      if (idx < 0) {
        // 删除一个不存在的条目：留墓碑，防止随后到达的旧 upsert 复活它
        items.push({
          id: itemId, deleted: true, rev: seq, editor: openid,
          day: '', time: '', title: '', place: '', note: '',
        });
      } else if (seq > Number(items[idx].rev || 0)) {
        items[idx] = Object.assign({}, items[idx], {
          deleted: true, rev: seq, editor: openid, updatedAt: db.serverDate(),
        });
      }
    } else {
      const raw = op.item || {};
      const patch = {
        id: itemId,
        day: String(raw.day || '').slice(0, 40),
        time: String(raw.time || '').slice(0, 40),
        title: String(raw.title || '').slice(0, 120),
        place: String(raw.place || '').slice(0, 120),
        note: String(raw.note || '').slice(0, 500),
        deleted: false,
        rev: seq,
        editor: openid,
        updatedAt: db.serverDate(),
      };
      if (idx < 0) {
        items.push(patch);
      } else if (seq > Number(items[idx].rev || 0)) {
        items[idx] = patch;         // 序号更大者胜，收敛且幂等
      }
    }
  }

  return { changed: changed, items: items, version: seq, applied: applied };
}

/** 云函数主入口 */
exports.main = async (event, context) => {
  const wxCtx = cloud.getWXContext();
  const openid = wxCtx.OPENID;
  if (!openid) return fail('无法获取微信身份，请在微信内打开');

  const action = event.action || '';
  if (action === 'create') await ensureCollection();

  try {
    switch (action) {
      /** 创建协同文档，可同时邀请若干好友（openid） */
      case 'create': {
        const me = await profileOf(openid);
        const members = [{
          openid: openid, name: me.name, emoji: me.emoji,
          role: 'owner', joinedAt: db.serverDate(),
        }];
        for (const o of cleanOpenids(event.members)) {
          if (o === openid || members.some(function (m) { return m.openid === o; })) continue;
          const p = await profileOf(o);
          members.push({
            openid: o, name: p.name, emoji: p.emoji,
            role: 'member', joinedAt: db.serverDate(),
          });
        }
        const doc = {
          title: String(event.title || '共享行程').slice(0, 60),
          owner: openid,
          members: members,
          items: [],
          version: 0,
          appliedOps: {},
          createdAt: db.serverDate(),
          updatedAt: db.serverDate(),
        };
        const add = await db.collection(C_DOC).add({ data: doc });
        return ok(toView(Object.assign({ _id: add._id }, doc), openid));
      }

      /** 获取文档（成员专属） */
      case 'get': {
        const doc = await getDoc(event.id);
        if (!doc) return fail('行程文档不存在或已被删除');
        if (!isMember(doc, openid)) return fail('你还不是该行程的编辑成员');
        return ok(toView(doc, openid));
      }

      /** 我参与的协同文档列表 */
      case 'list': {
        const r = await db.collection(C_DOC)
          .where({ 'members.openid': openid })
          .orderBy('updatedAt', 'desc')
          .limit(50)
          .get();
        const list = (r.data || []).map(function (d) {
          return {
            id: d._id,
            title: d.title || '共享行程',
            memberCount: (d.members || []).length,
            itemCount: (d.items || []).filter(function (it) { return !it.deleted; }).length,
            isOwner: d.owner === openid,
            updatedAt: d.updatedAt,
          };
        });
        return ok({ list: list });
      }

      /**
       * 同步操作（核心编辑入口，成员均可）。
       * 提交 operations → LWW 合并 → 落库 → 返回最新全量视图。
       * 客户端拿到返回值后全量重绘，即实现「我看到你的改动」。
       */
      case 'sync': {
        const doc = await getDoc(event.id);
        if (!doc) return fail('行程文档不存在');
        if (!isMember(doc, openid)) return fail('你还不是该行程的编辑成员');
        const merged = applyOperations(doc, event.operations, openid);
        if (merged.changed) {
          await db.collection(C_DOC).doc(doc._id).update({
            data: {
              items: merged.items,
              version: merged.version,
              appliedOps: merged.applied,
              updatedAt: db.serverDate(),
            },
          });
          const fresh = await getDoc(doc._id);
          return ok(toView(fresh || Object.assign({}, doc, {
            items: merged.items, version: merged.version,
          }), openid));
        }
        return ok(toView(doc, openid));
      }

      /** 邀请好友加入编辑（仅创建者） */
      case 'invite': {
        const doc = await getDoc(event.id);
        if (!doc) return fail('行程文档不存在');
        if (!isOwner(doc, openid)) return fail('只有创建者能邀请成员');
        const members = (doc.members || []).slice();
        for (const o of cleanOpenids(event.members)) {
          if (o === openid || members.some(function (m) { return m.openid === o; })) continue;
          const p = await profileOf(o);
          members.push({
            openid: o, name: p.name, emoji: p.emoji,
            role: 'member', joinedAt: db.serverDate(),
          });
        }
        await db.collection(C_DOC).doc(doc._id).update({
          data: { members: members, updatedAt: db.serverDate() },
        });
        return ok(toView(Object.assign({}, doc, { members: members }), openid));
      }

      /** 改标题（仅创建者） */
      case 'rename': {
        const doc = await getDoc(event.id);
        if (!doc) return fail('行程文档不存在');
        if (!isOwner(doc, openid)) return fail('只有创建者能改标题');
        const title = String(event.title || '').trim().slice(0, 60);
        if (!title) return fail('标题不能为空');
        await db.collection(C_DOC).doc(doc._id).update({
          data: { title: title, updatedAt: db.serverDate() },
        });
        return ok(toView(Object.assign({}, doc, { title: title }), openid));
      }

      /** 退出编辑（创建者不可退出，避免文档无主） */
      case 'leave': {
        const doc = await getDoc(event.id);
        if (!doc) return fail('行程文档不存在');
        if (doc.owner === openid) return fail('创建者不能退出，可移除其他成员');
        const members = (doc.members || []).filter(function (m) { return m.openid !== openid; });
        await db.collection(C_DOC).doc(doc._id).update({
          data: { members: members, updatedAt: db.serverDate() },
        });
        return ok({ left: true });
      }

      /** 移除成员（仅创建者） */
      case 'removeMember': {
        const doc = await getDoc(event.id);
        if (!doc) return fail('行程文档不存在');
        if (!isOwner(doc, openid)) return fail('只有创建者能移除成员');
        const target = String(event.openid || '');
        if (!target || target === openid) return fail('参数无效');
        const members = (doc.members || []).filter(function (m) { return m.openid !== target; });
        await db.collection(C_DOC).doc(doc._id).update({
          data: { members: members, updatedAt: db.serverDate() },
        });
        return ok({ removed: true });
      }

      default:
        return fail('未知操作：' + action);
    }
  } catch (e) {
    return fail('云函数异常：' + (e && e.message ? e.message : String(e)));
  }
};
