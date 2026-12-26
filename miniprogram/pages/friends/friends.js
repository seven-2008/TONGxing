/**
 * 好友页（微信云开发版）
 * ============================================================
 * 数据全部来自 utils/cloud-api.js（云端），不再是本地通讯录。
 * 核心链路：
 *   - 进入页面 → ensureProfile() 建云端档案，拿到我的同行号
 *   - dashboard() 一次拉取：好友 / 收到的申请 / 发出的申请
 *   - 分享卡片带 inviter=<我的同行号>，对方点开 → joinByInvite 一键互为好友
 *   - 输入同行号 → send 申请 → 对方 respond 同意 → 双向写入好友关系
 */
var cloudApi = require('../../utils/cloud-api');

Page({
    data: {
        loading: true,
        cloudOk: true,
        errMsg: '',

        // 我的档案
        code: '',
        name: '',
        emoji: '🧳',

        // 三个列表
        friends: [],
        incoming: [],
        outgoing: [],

        // 表单状态
        inputCode: '',
        sending: false,
        sendMsg: '',
        joining: false,

        // 分享邀请入参
        inviteCode: '',
        inviteFrom: '',
        autoInvite: false,
    },

    onLoad: function (query) {
        var invite = query && (query.inviter || query.invite || query.code);
        var from = query && (query.from || query.name);

        // 未登录用户从分享卡片直接进入：先记住邀请、跳登录，登录后自动回来。
        var app = getApp();
        if (invite && !app.isLoggedIn()) {
            app.globalData.pendingFriendInvite = {
                code: String(invite).toUpperCase(),
                from: from ? decodeURIComponent(from) : '一位好友',
            };
            wx.redirectTo({ url: '/pages/login/login' });
            return;
        }

        if (invite) {
            this.setData({
                inviteCode: String(invite).toUpperCase(),
                inviteFrom: from ? decodeURIComponent(from) : '一位好友',
                autoInvite: true,
                inputCode: String(invite).toUpperCase(),
            });
        }
    },

    onShow: function () {
        this.refresh();
    },

    /** 拉取云端档案 + 好友面板数据 */
    refresh: function () {
        var that = this;
        if (!cloudApi.available()) {
            this.setData({ cloudOk: false, loading: false, errMsg: '当前微信版本不支持云开发' });
            return;
        }
        this.setData({ loading: true, errMsg: '' });
        cloudApi.dashboard().then(function (res) {
            var d = res.data || {};
            that.setData({
                loading: false,
                cloudOk: true,
                code: d.code || '',
                name: d.name || that.data.name || '旅行者',
                emoji: d.emoji || '🧳',
                friends: d.friends || [],
                incoming: d.incoming || [],
                outgoing: d.outgoing || [],
            });
        }).catch(function (e) {
            that.setData({ loading: false, cloudOk: false, errMsg: e.message || '加载失败' });
        });
    },

    /** 手动重连/重试 */
    retry: function () {
        this.refresh();
    },

    /** 返回首页 */
    goHome: function () {
        wx.switchTab({ url: '/pages/home/home' });
    },

    /** 进入好友群聊列表 */
    goChats: function () {
        wx.navigateTo({ url: '/pages/chats/chats' });
    },

    /** 进入好友共同编辑行程 */
    goCodoc: function () {
        wx.navigateTo({ url: '/pages/codoc/codoc' });
    },

    /** 编辑昵称 */
    editName: function () {
        var that = this;
        wx.showModal({
            title: '修改同行昵称',
            editable: true,
            placeholderText: '输入你的昵称（最多12字）',
            content: that.data.name,
            success: function (r) {
                if (!r.confirm || !r.content) return;
                var name = String(r.content).trim().slice(0, 12);
                wx.showLoading({ title: '保存中' });
                cloudApi.updateProfile(name, that.data.emoji).then(function () {
                    wx.hideLoading();
                    that.setData({ name: name });
                    wx.showToast({ title: '已保存', icon: 'success' });
                }).catch(function (e) {
                    wx.hideLoading();
                    wx.showToast({ title: e.message, icon: 'none' });
                });
            },
        });
    },

    /** 复制我的同行号 */
    copyCode: function () {
        var that = this;
        if (!that.data.code) return;
        wx.setClipboardData({
            data: that.data.code,
            success: function () { wx.showToast({ title: '同行号已复制', icon: 'success' }); },
        });
    },

    /** 复制邀请文案（给非微信好友用，如群聊/其他渠道） */
    copyInvite: function () {
        var that = this;
        var text = '我在「同行旅行助手」做旅行计划，点卡片就能和我一起规划行程～我的同行号：' + (that.data.code || '');
        wx.setClipboardData({
            data: text,
            success: function () { wx.showToast({ title: '邀请文案已复制', icon: 'success' }); },
        });
    },

    /** 输入同行号 */
    onCodeInput: function (e) {
        this.setData({ inputCode: e.detail.value, sendMsg: '' });
    },

    /** 发送好友申请 */
    sendRequest: function () {
        var that = this;
        var code = String(that.data.inputCode || '').trim().toUpperCase();
        if (!code) {
            that.setData({ sendMsg: '请输入对方同行号' });
            return;
        }
        if (that.data.sending) return;
        that.setData({ sending: true, sendMsg: '' });
        cloudApi.send(code).then(function (res) {
            that.setData({ sending: false, sendMsg: res.data && res.data.already ? '已发过申请，等对方确认' : '申请已发出，等对方确认' });
            that.refresh();
        }).catch(function (e) {
            that.setData({ sending: false, sendMsg: e.message });
        });
    },

    /** 同意/拒绝申请 */
    respondRequest: function (e) {
        var that = this;
        var id = e.currentTarget.dataset.id;
        var accept = e.currentTarget.dataset.accept === '1' || e.currentTarget.dataset.accept === 1;
        cloudApi.respond(id, accept).then(function () {
            wx.showToast({ title: accept ? '已成为好友' : '已拒绝', icon: 'success' });
            that.refresh();
        }).catch(function (e) {
            wx.showToast({ title: e.message, icon: 'none' });
        });
    },

    /** 一键成为好友（分享卡片邀请） */
    joinByInvite: function () {
        var that = this;
        if (that.data.joining) return;
        that.setData({ joining: true });
        cloudApi.joinByInvite(that.data.inviteCode).then(function (res) {
            that.setData({ joining: false, inviteCode: '', autoInvite: false });
            var d = res.data || {};
            wx.showModal({
                title: '添加成功',
                content: '你和 ' + (d.friendName || '好友') + ' 已成为同行好友，可以一起规划行程了！',
                showCancel: false,
                success: function () { that.refresh(); },
            });
        }).catch(function (e) {
            that.setData({ joining: false });
            wx.showToast({ title: e.message, icon: 'none' });
        });
    },

    /** 删除好友 */
    removeFriend: function (e) {
        var that = this;
        var openid = e.currentTarget.dataset.openid;
        var name = e.currentTarget.dataset.name || '这位好友';
        if (!openid) return;
        wx.showModal({
            title: '删除好友',
            content: '确定删除「' + name + '」吗？删除后双方好友关系都会解除。',
            confirmColor: '#c0392b',
            success: function (r) {
                if (!r.confirm) return;
                cloudApi.remove(openid).then(function () {
                    wx.showToast({ title: '已删除', icon: 'success' });
                    that.refresh();
                }).catch(function (e) {
                    wx.showToast({ title: e.message, icon: 'none' });
                });
            },
        });
    },

    /** 分享卡片：带我的同行号，对方点开即可一键加好友 */
    onShareAppMessage: function () {
        var code = this.data.code || '';
        var name = this.data.name || '旅行者';
        return {
            title: name + ' 邀请你一起规划旅行 · 同行旅行助手',
            path: '/pages/friends/friends?inviter=' + encodeURIComponent(code) + '&from=' + encodeURIComponent(name),
        };
    },
});
