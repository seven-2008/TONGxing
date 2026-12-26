/**
 * 群聊列表页
 * ============================================================
 * 功能：
 *   1. 展示我参与的所有群聊（群名、成员头像、最后一条消息、时间）。
 *   2. 从「我的好友」勾选成员创建群聊（至少 1 位好友，最多 20 人含自己）。
 *   3. 点击进入 pages/chat/chat 聊天窗口，发送文字/图片/语音。
 *
 * 依赖：utils/cloud-api.js（好友列表）、utils/chat-api.js（群聊云端接口）。
 * 说明：群聊与好友共用同一套微信云开发环境，权限均由云函数校验。
 */
var cloudApi = require('../../utils/cloud-api');
var chatApi = require('../../utils/chat-api');

Page({
    data: {
        loading: true,
        cloudOk: true,
        errMsg: '',

        groups: [],          // 我参与的群聊
        friends: [],         // 好友列表（用于建群勾选）
        creating: false,     // 是否展开「创建群聊」面板
        groupName: '',       // 群名输入
        createBusy: false,
        createMsg: '',
    },

    onShow: function () {
        this.refresh();
    },

    /** 刷新群聊列表与好友列表 */
    refresh: function () {
        var that = this;
        if (!chatApi.available()) {
            that.setData({ loading: false, cloudOk: false, errMsg: '当前微信版本不支持云开发' });
            return;
        }
        that.setData({ loading: true, errMsg: '' });
        Promise.all([chatApi.dashboard(), cloudApi.list()]).then(function (res) {
            var groups = (res[0].data && res[0].data.groups) || [];
            var friends = (res[1].data && res[1].data.list) || [];
            that.setData({
                loading: false,
                cloudOk: true,
                groups: groups,
                // 保留已勾选状态，方便建群失败后重试
                friends: friends.map(function (f) {
                    return Object.assign({}, f, { _checked: !!f._checked });
                }),
            });
        }).catch(function (e) {
            that.setData({ loading: false, cloudOk: false, errMsg: e.message || '加载失败' });
        });
    },

    /** 展开/收起创建群聊面板 */
    toggleCreate: function () {
        var open = !this.data.creating;
        this.setData({
            creating: open,
            createMsg: '',
            friends: this.data.friends.map(function (f) {
                return Object.assign({}, f, { _checked: open ? f._checked : false });
            }),
        });
    },

    /** 群名输入 */
    onNameInput: function (e) {
        this.setData({ groupName: e.detail.value, createMsg: '' });
    },

    /** 勾选/取消勾选好友 */
    toggleFriend: function (e) {
        var openid = e.currentTarget.dataset.openid;
        var checked = !!(this.data.friends || []).find(function (f) { return f.openid === openid && f._checked; });
        var friends = this.data.friends.map(function (f) {
            if (f.openid === openid) f._checked = !checked;
            return f;
        });
        var n = friends.filter(function (f) { return f._checked; }).length;
        this.setData({ friends: friends, createMsg: n ? '已选 ' + n + ' 位好友' : '' });
    },

    /** 创建群聊 */
    createGroup: function () {
        var that = this;
        if (that.data.createBusy) return;
        var picked = (that.data.friends || []).filter(function (f) { return f._checked; })
            .map(function (f) { return f.openid; });
        if (picked.length === 0) {
            that.setData({ createMsg: '请至少勾选一位好友' });
            return;
        }
        var name = String(that.data.groupName || '').trim() || '同行群聊';
        that.setData({ createBusy: true, createMsg: '正在建群…' });
        chatApi.create(name, picked).then(function (res) {
            var d = res.data || {};
            that.setData({ createBusy: false, creating: false, groupName: '', createMsg: '' });
            wx.showToast({ title: '群聊已创建', icon: 'success' });
            wx.navigateTo({ url: '/pages/chat/chat?groupId=' + encodeURIComponent(d.groupId) + '&name=' + encodeURIComponent(name) });
        }).catch(function (e) {
            that.setData({ createBusy: false, createMsg: e.message });
        });
    },

    /** 进入群聊 */
    openGroup: function (e) {
        var id = e.currentTarget.dataset.id;
        var name = e.currentTarget.dataset.name || '同行群聊';
        if (!id) return;
        wx.navigateTo({ url: '/pages/chat/chat?groupId=' + encodeURIComponent(id) + '&name=' + encodeURIComponent(name) });
    },

    /** 返回好友页 */
    goFriends: function () {
        wx.navigateBack({
            fail: function () { wx.redirectTo({ url: '/pages/friends/friends' }); },
        });
    },
});
