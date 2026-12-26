/**
 * 协同规划云端调用封装（微信云开发）
 * ============================================================
 * 职责：负责「一起规划」这一块云端能力，对应云函数 cloudfunctions/trip。
 *   - 与 cloud-api.js（好友）并列：好友管关系，trip 管行程协作。
 *   - lazy 初始化 wx.cloud（首次调用时），失败不影响本地规划功能。
 *   - 所有方法返回 Promise，resolve 为 { ok, data }，reject(Error) 带可读提示。
 *
 * 前置条件：已开通云开发、已上传 cloudfunctions/friend 与 cloudfunctions/trip、
 *           已建 tx_trips 集合（权限「所有用户不可读写」）。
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

/** 读取本地昵称/头像，随调用带给云函数记录成员身份 */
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
        name: 'trip',
        data: payload,
    }).then(function (res) {
        var r = res && res.result ? res.result : null;
        if (!r || typeof r.ok !== 'boolean') {
            throw new Error('云函数返回格式异常，请确认已上传 cloudfunctions/trip');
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
            throw new Error('云函数未部署：请右键 cloudfunctions/trip 上传并部署（云端安装依赖）');
        }
        if (msg.indexOf('-504002') !== -1 || msg.indexOf('code exit unexpected') !== -1) {
            // 云函数已存在但运行失败：常见为依赖加载失败（如 sax@2.0.0 不兼容 Node16）或执行超时
            throw new Error('云函数运行失败（-504002）：请稍后重试；若持续出现，请重新上传 cloudfunctions/trip（云端安装依赖）');
        }
        if (msg.indexOf('env') !== -1 || msg.indexOf('not exist') !== -1) {
            throw new Error('云环境未开通：请在开发者工具点「云开发」开通环境');
        }
        throw new Error(msg);
    });
}

module.exports = {
    /** 云开发能力探测 */
    available: function () { return !!wx.cloud; },

    /** 创建协同行程，把本地候选方案上传；data 即行程视图 */
    create: function (title, fields, candidates) {
        return call('create', { title: title, fields: fields || [], candidates: candidates || [] });
    },

    /** 凭 6 位行程码加入 */
    join: function (code) {
        return call('join', { code: code });
    },

    /** 拉取行程最新数据 */
    get: function (id) {
        return call('get', { id: id });
    },

    /** 我参与的行程列表 */
    list: function () {
        return call('list');
    },

    /** 同步候选方案到云端（成员均可） */
    syncCandidates: function (id, fields, candidates) {
        return call('syncCandidates', { id: id, fields: fields || [], candidates: candidates || [] });
    },

    /** 投票（一人一票，改投自动移旧票） */
    vote: function (id, candidateId) {
        return call('vote', { id: id, candidateId: candidateId });
    },

    /** 取消我的投票 */
    unvote: function (id) {
        return call('unvote', { id: id });
    },

    /** 确定最终方案（仅创建者） */
    confirm: function (id, finalPlanId, timeline) {
        return call('confirm', { id: id, finalPlanId: finalPlanId, timeline: timeline || [] });
    },

    /** 退出行程（创建者不可） */
    leave: function (id) {
        return call('leave', { id: id });
    },
};
