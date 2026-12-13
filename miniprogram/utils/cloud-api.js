/**
 * 好友系统云调用封装（微信云开发）
 * ============================================================
 * 职责：只负责"好友"这一块云端能力，其余业务仍走本地 local-store。
 * 设计：
 *   - lazy 初始化 wx.cloud（在首次调用时初始化，避免 app 启动即依赖云环境）。
 *   - 统一 call(action, data) 出口：自动带上本地昵称/头像，统一错误提示。
 *   - 所有方法返回 Promise，resolve 为 { ok, data } 或 reject(Error)。
 *
 * 前置条件：用户已在微信开发者工具开通云开发，并上传 cloudfunctions/friend。
 */
var localStore = require('./local-store');

var inited = false;

/** 初始化云开发（幂等） */
function ensureInit() {
    if (inited) return true;
    if (!wx.cloud) {
        throw new Error('当前基础库不支持云开发，请将调试基础库调到 2.2.3 以上');
    }
    wx.cloud.init({ traceUser: true });
    inited = true;
    return true;
}

/** 读取本地昵称/头像，随调用带给云函数建档 */
function identity() {
    var st = localStore.getState();
    var p = st.profile || {};
    return { name: p.name || '旅行者', emoji: p.emoji || '🧳' };
}

/**
 * 统一调用云函数
 * @param {string} action 云函数 action
 * @param {object} data 额外参数
 * @returns Promise<{ok, data}>
 */
function call(action, data) {
    try {
        ensureInit();
    } catch (e) {
        return Promise.reject(e);
    }
    var payload = Object.assign({}, data || {}, identity(), { action: action });
    return wx.cloud.callFunction({
        name: 'friend',
        data: payload,
    }).then(function (res) {
        var r = res && res.result ? res.result : null;
        if (!r || typeof r.ok !== 'boolean') {
            throw new Error('云函数返回格式异常，请确认已上传 cloudfunctions/friend');
        }
        if (!r.ok) {
            var err = new Error(r.msg || '操作失败');
            err.server = true;
            throw err;
        }
        return { ok: true, data: r.data || null };
    }).catch(function (e) {
        if (e && e.server) throw e;
        var msg = (e && e.errMsg) || (e && e.message) || String(e);
        if (msg.indexOf('FunctionName parameter') !== -1 || msg.indexOf('not found') !== -1 || msg.indexOf('-501000') !== -1) {
            throw new Error('云函数未部署：请在开发者工具右键 cloudfunctions/friend 上传');
        }
        if (msg.indexOf('env') !== -1 || msg.indexOf('not exist') !== -1) {
            throw new Error('云环境未开通：请在开发者工具点「云开发」开通环境');
        }
        throw new Error(msg);
    });
}

module.exports = {
    /** 云开发是否可用（仅能力探测） */
    available: function () {
        return !!wx.cloud;
    },

    /** 登录建档，返回 {openid, code, name, emoji} */
    login: function () {
        return call('login');
    },

    /** 更新昵称/头像 */
    updateProfile: function (name, emoji) {
        return call('ensure', { name: name, emoji: emoji });
    },

    /** 发送好友申请 */
    send: function (code) {
        return call('send', { code: code });
    },

    /** 同意/拒绝申请 */
    respond: function (id, accept) {
        return call('respond', { id: id, accept: accept });
    },

    /** 一键成为好友（分享邀请） */
    joinByInvite: function (code) {
        return call('joinByInvite', { code: code });
    },

    /** 好友列表 */
    list: function () {
        return call('list');
    },

    /** 收到的申请 */
    incoming: function () {
        return call('incoming');
    },

    /** 发出的申请 */
    outgoing: function () {
        return call('outgoing');
    },

    /** 删除好友 */
    remove: function (friendOpenid) {
        return call('remove', { friendOpenid: friendOpenid });
    },

    /** 一次性拉全部好友页数据 */
    dashboard: function () {
        return call('dashboard');
    },
};
