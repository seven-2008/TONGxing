/**
 * 好友协同编辑云端调用封装（微信云开发）
 * ============================================================
 * 职责：只负责「共同编辑行程」这一块云端能力，对应云函数 cloudfunctions/codoc。
 *   - 与 cloud-api.js（好友关系）、trip-api.js（方案协作）三者并列，互不干扰。
 *   - lazy 初始化 wx.cloud（首次调用时），失败不影响其他功能。
 *   - 所有方法返回 Promise，resolve 为 { ok, data }，reject(Error) 带可读提示。
 *
 * 编辑模型：文档由条目组成，每个操作 { opId, kind, item }，批量提交给 sync；
 *   服务端按 LWW 合并后返回最新全量视图，前端据此重绘。
 *
 * 前置条件：已开通云开发、已上传 cloudfunctions/codoc、已建 tx_codocs 集合
 *           （权限「所有用户不可读写」）。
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

/** 读取本地昵称/头像，随调用带给云函数（仅用于建档备注） */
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
        name: 'codoc',
        data: payload,
    }).then(function (res) {
        var r = res && res.result ? res.result : null;
        if (!r || typeof r.ok !== 'boolean') {
            throw new Error('云函数返回格式异常，请确认已上传 cloudfunctions/codoc');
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
            throw new Error('云函数未部署：请右键 cloudfunctions/codoc 上传并部署（云端安装依赖）');
        }
        if (msg.indexOf('env') !== -1 || msg.indexOf('not exist') !== -1) {
            throw new Error('云环境未开通：请在开发者工具点「云开发」开通环境');
        }
        throw new Error(msg);
    });
}

/** 生成一个本机唯一操作 id（用于幂等去重，离线重发安全） */
function genOpId() {
    return 'op-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

module.exports = {
    /** 云开发能力探测 */
    available: function () { return !!wx.cloud; },

    /** 生成操作 id（页面构造 operations 时用） */
    opId: genOpId,

    /** 创建协同文档，members 为好友 openid 数组；data 即文档视图 */
    create: function (title, members) {
        return call('create', { title: title, members: members || [] });
    },

    /** 我参与的协同文档列表 */
    list: function () {
        return call('list');
    },

    /** 获取文档最新全量视图 */
    get: function (id) {
        return call('get', { id: id });
    },

    /**
     * 同步操作（核心编辑入口）。
     * @param {string} id 文档 id
     * @param {Array} operations [{opId, kind:'upsert'|'delete', item:{id,day,time,title,place,note}}]
     * @returns Promise<{ok,data:最新文档视图}>
     */
    sync: function (id, operations) {
        return call('sync', { id: id, operations: operations || [] });
    },

    /** 邀请好友加入编辑（仅创建者） */
    invite: function (id, members) {
        return call('invite', { id: id, members: members || [] });
    },

    /** 改标题（仅创建者） */
    rename: function (id, title) {
        return call('rename', { id: id, title: title });
    },

    /** 退出编辑（创建者不可） */
    leave: function (id) {
        return call('leave', { id: id });
    },

    /** 移除成员（仅创建者） */
    removeMember: function (id, openid) {
        return call('removeMember', { id: id, openid: openid });
    },
};
