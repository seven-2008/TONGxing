/**
 * 同行旅行助手 · 协同规划云函数（微信云开发）
 * ============================================================
 * 职责：让两个及以上微信用户围绕「同一份行程」协作——
 *   1. 创建者把本地候选方案上传云端，生成一个 6 位「行程码」。
 *   2. 好友输入行程码加入，成为成员；成员共享同一份候选方案与时间轴。
 *   3. 投票按 openid 记录（tx_trips 内嵌 ballots），实现真正「一人一票」，
 *      跨设备、跨账号可见，替代本地 votes 的演示计数。
 *   4. 创建者可一键确定最终方案，同步给所有成员。
 *
 * 设计要点：
 *   - 身份来自 cloud.getWXContext().OPENID，无法伪造。
 *   - 单集合 tx_trips：行程主档内嵌成员、候选、票数、时间轴，避免多表 join。
 *   - 集合权限「所有用户不可读写」，所有读写都经本云函数（管理端身份）。
 *   - 幂等：重复加入、重复投票、重复同步不会产生脏数据。
 *
 * 调用约定（前端 utils/trip-api.js）：
 *   wx.cloud.callFunction({ name: 'trip', data: { action: '...', ... } })
 * 返回统一结构：{ ok: boolean, data?: any, msg?: string }
 */
const cloud = require('wx-server-sdk');

// 使用调用方当前云环境（小程序只需一个云环境，不写死 env id）
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;

const C_TRIP = 'tx_trips';

/** 统一返回 */
function ok(data) { return { ok: true, data: data || null }; }
function fail(msg) { return { ok: false, msg: msg || '操作失败' }; }

/** 确保集合存在（首次部署时自动建，已存在则忽略） */
async function ensureCollection() {
  try {
    await db.createCollection(C_TRIP);
  } catch (e) {
    // -501001 / already exists 视为已存在
  }
}

/** 生成 6 位行程码（去掉易混淆的 O/0/I/1） */
function genCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 6; i += 1) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

/** 生成一个未被占用的行程码（最多重试 8 次） */
async function genUniqueCode() {
  for (let i = 0; i < 8; i += 1) {
    const code = genCode();
    const r = await db.collection(C_TRIP).where({ code }).count();
    if (r.total === 0) return code;
  }
  // 极端兜底：加两位时间戳尾数，保证唯一
  return genCode() + String(Date.now()).slice(-2);
}

/** 按行程码取行程 */
async function getByCode(code) {
  if (!code) return null;
  const r = await db.collection(C_TRIP)
    .where({ code: String(code).trim().toUpperCase() })
    .limit(1).get();
  return r.data && r.data[0] ? r.data[0] : null;
}

/** 按 id 取行程 */
async function getById(id) {
  if (!id) return null;
  try {
    const r = await db.collection(C_TRIP).doc(id).get();
    return r.data || null;
  } catch (e) {
    return null;
  }
}

/** 判断 openid 是否为成员 */
function isMember(t, openid) {
  return !!(t && t.members && t.members.some(function (m) { return m.openid === openid; }));
}

/** 息肉人数统计：把 ballots 归一化成 { candidateId: count } */
function tally(ballots) {
  const votes = {};
  Object.keys(ballots || {}).forEach(function (cid) {
    const voters = ballots[cid] || [];
    votes[cid] = voters.length;
  });
  return votes;
}

/**
 * 组装返回给前端的行程视图：
 *   - 隐藏 ballots 明细（只回传票数与「我投了哪个」），减少传输与信息暴露。
 *   - myVote 用于前端高亮当前用户已投方案。
 */
function toView(t, openid) {
  const ballots = t.ballots || {};
  let myVote = '';
  Object.keys(ballots).forEach(function (cid) {
    if ((ballots[cid] || []).indexOf(openid) >= 0) myVote = cid;
  });
  return {
    id: t._id,
    code: t.code,
    title: t.title || '共享行程',
    owner: t.owner,
    isOwner: t.owner === openid,
    members: t.members || [],
    fields: t.fields || [],
    candidates: t.candidates || [],
    votes: tally(ballots),
    myVote: myVote,
    voteCount: Object.keys(ballots).reduce(function (n, cid) { return n + (ballots[cid] || []).length; }, 0),
    finalPlanId: t.finalPlanId || '',
    timeline: t.timeline || [],
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

/** 成员昵称写入（截断，防止超长） */
function nameOf(event) {
  return String(event.name || '旅行者').slice(0, 12);
}
function emojiOf(event) {
  return event.emoji || '🧳';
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
      /** 创建协同行程：把本地候选方案上传，返回行程码 */
      case 'create': {
        const code = await genUniqueCode();
        const doc = {
          code: code,
          owner: openid,
          title: String(event.title || '共享行程').slice(0, 40),
          members: [{ openid: openid, name: nameOf(event), emoji: emojiOf(event), role: 'owner' }],
          fields: Array.isArray(event.fields) ? event.fields : [],
          candidates: Array.isArray(event.candidates) ? event.candidates : [],
          ballots: {},
          finalPlanId: '',
          timeline: [],
          createdAt: db.serverDate(),
          updatedAt: db.serverDate(),
        };
        const add = await db.collection(C_TRIP).add({ data: doc });
        return ok(toView(Object.assign({ _id: add._id }, doc), openid));
      }

      /** 凭行程码加入（幂等：已加入直接返回） */
      case 'join': {
        const code = String(event.code || '').trim().toUpperCase();
        if (!code) return fail('请输入行程码');
        const t = await getByCode(code);
        if (!t) return fail('没有找到这个行程码，请核对后重试');

        if (!isMember(t, openid)) {
          const me = { openid: openid, name: nameOf(event), emoji: emojiOf(event), role: 'member' };
          await db.collection(C_TRIP).doc(t._id).update({
            data: { members: _.push([me]), updatedAt: db.serverDate() },
          });
          t.members = (t.members || []).concat([me]);
        }
        return ok(toView(t, openid));
      }

      /** 获取行程最新数据（成员专属） */
      case 'get': {
        const t = await getById(event.id);
        if (!t) return fail('行程不存在或已被删除');
        if (!isMember(t, openid)) return fail('你还不是该行程成员，请输入行程码加入');
        return ok(toView(t, openid));
      }

      /** 我参与的所有行程（按更新时间倒序） */
      case 'list': {
        const r = await db.collection(C_TRIP)
          .where({ 'members.openid': openid })
          .orderBy('updatedAt', 'desc')
          .limit(20)
          .get();
        const list = (r.data || []).map(function (t) {
          return {
            id: t._id,
            code: t.code,
            title: t.title || '共享行程',
            memberCount: (t.members || []).length,
            isOwner: t.owner === openid,
            voteCount: Object.keys(t.ballots || {}).reduce(function (n, cid) { return n + ((t.ballots[cid] || []).length); }, 0),
            updatedAt: t.updatedAt,
          };
        });
        return ok({ list: list });
      }

      /** 同步候选方案到云端（成员均可，保证「一起规划」） */
      case 'syncCandidates': {
        const t = await getById(event.id);
        if (!t) return fail('行程不存在');
        if (!isMember(t, openid)) return fail('你还不是该行程成员');
        const patch = { updatedAt: db.serverDate() };
        if (Array.isArray(event.fields)) patch.fields = event.fields;
        if (Array.isArray(event.candidates)) patch.candidates = event.candidates;
        await db.collection(C_TRIP).doc(t._id).update({ data: patch });
        return ok({
          synced: true,
          candidateCount: (patch.candidates || t.candidates || []).length,
        });
      }

      /**
       * 投票：一人一票，重复投同一方案视为幂等，改投会自动移除旧票。
       * 返回最新票数与我的选择，前端据此高亮。
       */
      case 'vote': {
        const t = await getById(event.id);
        if (!t) return fail('行程不存在');
        if (!isMember(t, openid)) return fail('你还不是该行程成员，无法投票');
        const cid = String(event.candidateId || '');
        if (!cid) return fail('缺少方案编号');

        const ballots = JSON.parse(JSON.stringify(t.ballots || {}));
        // 先移除我在任何方案上的旧票（保证一人一票）
        Object.keys(ballots).forEach(function (key) {
          ballots[key] = (ballots[key] || []).filter(function (o) { return o !== openid; });
        });
        // 再加到目标方案（幂等：重复加不会出现两次）
        if (!ballots[cid]) ballots[cid] = [];
        if (ballots[cid].indexOf(openid) < 0) ballots[cid].push(openid);

        await db.collection(C_TRIP).doc(t._id).update({
          data: { ballots: ballots, updatedAt: db.serverDate() },
        });
        return ok({ votes: tally(ballots), myVote: cid, voteCount: ballots[cid].length });
      }

      /** 取消我的投票 */
      case 'unvote': {
        const t = await getById(event.id);
        if (!t) return fail('行程不存在');
        if (!isMember(t, openid)) return fail('你还不是该行程成员');
        const ballots = JSON.parse(JSON.stringify(t.ballots || {}));
        Object.keys(ballots).forEach(function (key) {
          ballots[key] = (ballots[key] || []).filter(function (o) { return o !== openid; });
        });
        await db.collection(C_TRIP).doc(t._id).update({
          data: { ballots: ballots, updatedAt: db.serverDate() },
        });
        return ok({ votes: tally(ballots), myVote: '' });
      }

      /** 确定最终方案（仅创建者，避免多人同时确定产生分歧） */
      case 'confirm': {
        const t = await getById(event.id);
        if (!t) return fail('行程不存在');
        if (!isMember(t, openid)) return fail('你还不是该行程成员');
        if (t.owner !== openid) return fail('只有行程创建者能确定最终方案');
        const fid = String(event.finalPlanId || '');
        if (!fid) return fail('缺少方案编号');
        await db.collection(C_TRIP).doc(t._id).update({
          data: {
            finalPlanId: fid,
            timeline: Array.isArray(event.timeline) ? event.timeline : [],
            updatedAt: db.serverDate(),
          },
        });
        return ok({ finalPlanId: fid, confirmed: true });
      }

      /** 退出行程（创建者不可退出，避免行程无主） */
      case 'leave': {
        const t = await getById(event.id);
        if (!t) return fail('行程不存在');
        if (!isMember(t, openid)) return ok({ left: false });
        if (t.owner === openid) return fail('创建者不能退出，请让其他成员新建行程');
        const members = (t.members || []).filter(function (m) { return m.openid !== openid; });
        await db.collection(C_TRIP).doc(t._id).update({
          data: { members: members, updatedAt: db.serverDate() },
        });
        return ok({ left: true });
      }

      default:
        return fail('未知操作：' + action);
    }
  } catch (e) {
    return fail('云函数异常：' + (e && e.message ? e.message : String(e)));
  }
};
