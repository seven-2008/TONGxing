// 同行好友数据访问：与网页版同一套云数据库 RPC（tx_profiles / tx_requests / tx_friendships）。
// 同行号即身份凭证：8 位「XXXX-XXXX」，本机保存，云端按同行号收发申请。
const { cloud } = require('./cloud');

const FX_KEY = 'tongxing-fx-v1';
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 去掉易混淆的 I L O 0 1

function pick() {
    return ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
}

function randomCode() {
    return pick() + pick() + pick() + pick() + '-' + pick() + pick() + pick() + pick();
}

function normalizeCode(v) {
    return String(v || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 9);
}

// 读取（或首次生成）本机身份
function readIdentity() {
    try {
        const raw = wx.getStorageSync(FX_KEY);
        if (raw && typeof raw === 'object' && typeof raw.code === 'string' && raw.code.length >= 4) {
            return raw;
        }
    } catch (e) { /* 存储不可用 */ }
    const v = { code: randomCode(), name: '旅行者', emoji: '🧳' };
    saveIdentity(v);
    return v;
}

function saveIdentity(v) {
    try {
        wx.setStorageSync(FX_KEY, {
            code: v.code,
            name: v.name || '旅行者',
            emoji: v.emoji || '🧳',
        });
    } catch (e) { /* 忽略 */ }
}

function ensureIdentity() {
    const saved = readIdentity();
    return {
        code: saved.code,
        name: saved.name || '旅行者',
        emoji: saved.emoji || '🧳',
    };
}

async function rpc(fn, params) {
    try {
        return await cloud.database.rpc(fn, params);
    } catch (e) {
        return { data: null, error: { message: (e && e.message) || '网络错误' } };
    }
}

async function syncProfile(me) {
    const { error } = await rpc('tx_profile_upsert', {
        p_code: me.code,
        p_name: me.name,
        p_emoji: me.emoji,
    });
    return error;
}

// 一次性拉取：先同步身份，再并行取收到的申请 / 发出的申请 / 好友列表
async function loadAll() {
    const me = ensureIdentity();
    const pErr = await syncProfile(me);
    if (pErr) {
        return { me, loaded: true, err: pErr.message || '同步失败', incoming: [], outgoing: [], friends: [] };
    }
    const [inc, out, fr] = await Promise.all([
        rpc('tx_friend_incoming', { p_code: me.code }),
        rpc('tx_friend_outgoing', { p_code: me.code }),
        rpc('tx_friend_list', { p_code: me.code }),
    ]);
    const reqErr = (inc.error || out.error || fr.error)
        ? ((inc.error || out.error || fr.error).message || '部分数据加载失败')
        : '';
    return {
        me,
        loaded: true,
        err: '',
        reqErr,
        incoming: Array.isArray(inc.data) ? inc.data : [],
        outgoing: Array.isArray(out.data) ? out.data : [],
        friends: Array.isArray(fr.data) ? fr.data : [],
    };
}

async function sendRequest(me, toCode) {
    return rpc('tx_friend_send', {
        p_from_code: me.code,
        p_from_name: me.name,
        p_to_code: toCode,
    });
}

async function respond(reqId, meCode, accept) {
    return rpc('tx_friend_respond', {
        p_req_id: Number(reqId),
        p_me_code: meCode,
        p_accept: !!accept,
    });
}

async function removeFriend(meCode, peerCode) {
    return rpc('tx_friend_remove', { p_me_code: meCode, p_peer_code: peerCode });
}

module.exports = {
    FX_KEY,
    ensureIdentity,
    saveIdentity,
    normalizeCode,
    loadAll,
    sendRequest,
    respond,
    removeFriend,
};
