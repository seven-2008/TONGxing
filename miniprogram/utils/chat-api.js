/**
 * 好友群聊云调用封装（微信云开发）
 * ============================================================
 * 职责：封装 cloudfunctions/chat 的全部 action，供群聊列表页与聊天页调用。
 * 设计：与 utils/cloud-api.js 保持一致的 lazy 初始化与错误提示风格。
 *   - ensureInit(): 首次调用时初始化 wx.cloud，幂等。
 *   - call(action, data): 统一出口，把 {ok, data} 解包成 Promise。
 *   - upload(): 图片/语音二进制上传到云存储，返回 fileID，供 send 落库。
 *
 * 前置条件：开通云开发并上传 chat 云函数；tx_groups / tx_group_msgs 权限设为
 *           「所有用户不可读写」。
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

/** 统一调用 chat 云函数 */
function call(action, data) {
    try {
        ensureInit();
    } catch (e) {
        return Promise.reject(e);
    }
    return wx.cloud.callFunction({
        name: 'chat',
        data: Object.assign({}, data || {}, { action: action }),
    }).then(function (res) {
        var r = res && res.result ? res.result : null;
        if (!r || typeof r.ok !== 'boolean') {
            throw new Error('云函数返回格式异常，请确认已上传 cloudfunctions/chat');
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
            throw new Error('云函数未部署：请在开发者工具右键 cloudfunctions/chat 上传');
        }
        if (msg.indexOf('env') !== -1 || msg.indexOf('not exist') !== -1) {
            throw new Error('云环境未开通：请在开发者工具点「云开发」开通环境');
        }
        throw new Error(msg);
    });
}

/**
 * 上传图片/语音到云存储
 * @param {string} filePath 本地临时文件路径
 * @param {string} groupId 群编号（用于分目录）
 * @param {string} kind 'image' | 'voice'
 * @returns Promise<{fileID}> 云文件 ID
 */
function upload(filePath, groupId, kind) {
    try {
        ensureInit();
    } catch (e) {
        return Promise.reject(e);
    }
    var st = localStore.getState();
    var p = st.profile || {};
    var ext = kind === 'voice' ? 'mp3' : 'jpg';
    var safeGroup = String(groupId || 'g').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
    var seed = String(p.name || 'u').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'u';
    var cloudPath = 'chat/' + safeGroup + '/' + seed + '-' + Date.now() + '-' +
        Math.floor(Math.random() * 100000) + '.' + ext;
    return wx.cloud.uploadFile({ cloudPath: cloudPath, filePath: filePath }).then(function (res) {
        if (!res || !res.fileID) throw new Error('文件上传失败，请重试');
        return { fileID: res.fileID };
    });
}

module.exports = {
    /** 云开发是否可用 */
    available: function () { return !!wx.cloud; },

    /** 拉取我的群聊列表 */
    dashboard: function () { return call('dashboard'); },

    /** 创建群聊：{name, memberOpenids} */
    create: function (name, memberOpenids) {
        return call('create', { name: name, memberOpenids: memberOpenids });
    },

    /** 邀请好友入群 */
    invite: function (groupId, memberOpenids) {
        return call('invite', { groupId: groupId, memberOpenids: memberOpenids });
    },

    /** 增量拉取群消息 */
    messages: function (groupId, afterSeq, limit) {
        return call('messages', { groupId: groupId, afterSeq: afterSeq || 0, limit: limit || 60 });
    },

    /** 发送消息：{groupId, type, text, fileID, duration} */
    send: function (payload) { return call('send', payload); },

    /** 退出群聊 */
    leave: function (groupId) { return call('leave', { groupId: groupId }); },

    /** 解散群聊（仅群主） */
    dismiss: function (groupId) { return call('dismiss', { groupId: groupId }); },

    /** 上传图片/语音文件 */
    upload: upload,
};
