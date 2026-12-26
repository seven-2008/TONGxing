/**
 * 群聊窗口页（文字 / 图片 / 语音，体验对齐微信聊天）
 * ============================================================
 * 功能：
 *   1. 文字消息：输入框 + 发送按钮，回车即发。
 *   2. 图片消息：拍照/相册选择 → 上传云存储 → 发送 image 消息 → 点击全屏预览。
 *   3. 语音消息：按住「按住 说话」录音，松手上传并发送；点击气泡播放，显示秒数。
 *   4. 实时同步：3 秒按 seq 增量轮询，去重追加并自动滚到底部。
 *   5. 群成员管理：查看成员、拉好友入群、退出/解散群聊。
 *
 * 依赖：utils/chat-api.js（群聊云接口 + 文件上传）、utils/cloud-api.js（好友列表）。
 * 说明：录音需要 scope.record 权限；app.json 已声明用途。
 */
var chatApi = require('../../utils/chat-api');
var cloudApi = require('../../utils/cloud-api');

var POLL_MS = 3000;   // 轮询间隔（与共同编辑页一致）

Page({
    data: {
        groupId: '',
        groupName: '同行群聊',
        group: null,
        myOpenid: '',
        myName: '',
        myEmoji: '🧳',

        messages: [],
        lastSeq: 0,
        scrollSeq: 0,
        loading: true,
        errMsg: '',
        sending: false,

        inputText: '',
        showMore: false,       // 底部「+」扩展栏
        showMembers: false,    // 成员面板
        inviteOpen: false,     // 邀请好友面板
        inviteFriends: [],
        inviteMsg: '',

        // 语音录制状态
        recording: false,
        recordCancel: false,
        recordSec: 0,
        audioTip: '',
        playingSeq: 0,

        // 预览图片列表（wx.previewImage 需要 URL 数组）
        previewUrls: [],
    },

    /* ==================== 生命周期 ==================== */

    /** 返回群聊列表 */
    goBack: function () {
        wx.navigateBack({
            fail: function () { wx.redirectTo({ url: '/pages/chats/chats' }); },
        });
    },


    onLoad: function (query) {
        var id = (query && query.groupId) || '';
        var name = (query && query.name) || '同行群聊';
        this.setData({ groupId: id, groupName: decodeURIComponent(name) });

        // 初始化录音管理器与音频播放器
        this.initRecorder();
        this.audioCtx = wx.createInnerAudioContext();
        var self = this;
        this.audioCtx.onEnded(function () { self.setData({ playingSeq: 0 }); });
        this.audioCtx.onError(function () {
            self.setData({ playingSeq: 0, audioTip: '语音播放失败，请重试' });
        });

        this.loadIdentity();
        this.pullMessages(true);
        this.pollTimer = setInterval(function () { self.pullMessages(false); }, POLL_MS);
    },

    onUnload: function () {
        this.stopPolling();
        this.stopAudio();
        if (this.recorderManager) {
            try { this.recorderManager.stop(); } catch (e) { /* 忽略 */ }
        }
    },

    onHide: function () {
        this.stopPolling();
        this.stopAudio();
    },

    onShow: function () {
        var self = this;
        if (this.data.groupId) {
            this.stopPolling();
            this.pullMessages(false);
            this.pollTimer = setInterval(function () { self.pullMessages(false); }, POLL_MS);
        }
    },

    stopPolling: function () {
        if (this.pollTimer) {
            clearInterval(this.pollTimer);
            this.pollTimer = null;
        }
    },

    /** 读取云端身份（用于气泡左右与成员判断） */
    loadIdentity: function () {
        var self = this;
        cloudApi.login().then(function (res) {
            var d = res.data || {};
            self.setData({ myOpenid: d.openid || '', myName: d.name || '旅行者', myEmoji: d.emoji || '🧳' });
        }).catch(function () { /* 身份获取失败不阻塞消息拉取 */ });
    },

    /* ==================== 消息拉取与合并 ==================== */

    /** 增量拉取消息（silent=true 时静默，不弹 loading） */
    pullMessages: function (silent) {
        var self = this;
        if (!this.data.groupId || this.pulling) return;
        if (!chatApi.available()) {
            this.setData({ loading: false, errMsg: '当前微信版本不支持云开发' });
            return;
        }
        this.pulling = true;
        if (!silent) this.setData({ loading: false });
        chatApi.messages(this.data.groupId, this.data.lastSeq, 60).then(function (res) {
            var d = res.data || {};
            var incoming = (d.messages || []).map(function (m) {
                return Object.assign({}, m, {
                    durationSec: m.duration ? Math.max(1, Math.round(m.duration / 1000)) : 0,
                });
            });
            var merged = self.data.messages.slice();
            var known = {};
            merged.forEach(function (m) { known[m.seq] = true; });
            incoming.forEach(function (m) {
                if (!known[m.seq]) { merged.push(m); known[m.seq] = true; }
            });
            merged.sort(function (a, b) { return a.seq - b.seq; });
            // 单次最多保留最近 200 条，避免长会话渲染压力
            if (merged.length > 200) merged = merged.slice(merged.length - 200);
            var lastSeq = Math.max(self.data.lastSeq, Number(d.seq || 0));
            var patch = {
                loading: false,
                errMsg: '',
                messages: merged,
                lastSeq: lastSeq,
                group: d.group || self.data.group,
            };
            if (incoming.length > 0) patch.scrollSeq = merged[merged.length - 1].seq;
            self.setData(patch);
            self.pulling = false;
        }).catch(function (e) {
            self.pulling = false;
            self.setData({ loading: false, errMsg: e.message || '消息加载失败' });
        });
    },

    /** 发送成功后合并自己发的消息（随后轮询会按 seq 去重） */
    appendMessage: function (msg) {
        var list = this.data.messages.slice();
        if (list.some(function (m) { return m.seq === msg.seq; })) return;
        list.push(Object.assign({}, msg, {
            durationSec: msg.duration ? Math.max(1, Math.round(msg.duration / 1000)) : 0,
        }));
        list.sort(function (a, b) { return a.seq - b.seq; });
        this.setData({
            messages: list,
            lastSeq: Math.max(this.data.lastSeq, msg.seq),
            scrollSeq: msg.seq,
        });
    },

    /* ==================== 文字消息 ==================== */

    onTextInput: function (e) {
        this.setData({ inputText: e.detail.value, showMore: false });
    },

    sendText: function () {
        var self = this;
        var text = String(this.data.inputText || '').trim();
        if (!text || this.data.sending) return;
        this.setData({ sending: true, inputText: '', showMore: false });
        chatApi.send({ groupId: this.data.groupId, type: 'text', text: text }).then(function (res) {
            self.setData({ sending: false });
            if (res.data && res.data.message) self.appendMessage(res.data.message);
        }).catch(function (e) {
            self.setData({ sending: false, inputText: text, audioTip: e.message });
            wx.showToast({ title: e.message, icon: 'none' });
        });
    },

    /* ==================== 图片消息 ==================== */

    /** 点击「+」展开/收起扩展栏 */
    toggleMore: function () {
        this.setData({ showMore: !this.data.showMore, showMembers: false });
    },

    /** 选择图片来源：拍照 / 相册 */
    chooseImage: function () {
        var self = this;
        this.setData({ showMore: false });
        wx.showActionSheet({
            itemList: ['拍照', '从相册选择'],
            success: function (r) {
                var source = r.tapIndex === 0 ? ['camera'] : ['album'];
                if (wx.chooseMedia) {
                    wx.chooseMedia({
                        count: 1,
                        mediaType: ['image'],
                        sourceType: source,
                        sizeType: ['compressed'],
                        success: function (res) {
                            var f = res.tempFiles && res.tempFiles[0];
                            if (f && f.tempFilePath) self.sendImage(f.tempFilePath);
                        },
                    });
                } else {
                    wx.chooseImage({
                        count: 1,
                        sourceType: source,
                        sizeType: ['compressed'],
                        success: function (res) {
                            var p = res.tempFilePaths && res.tempFilePaths[0];
                            if (p) self.sendImage(p);
                        },
                    });
                }
            },
            fail: function () { /* 用户取消 */ },
        });
    },

    /** 上传图片并发送 */
    sendImage: function (filePath) {
        var self = this;
        if (this.data.sending) return;
        this.setData({ sending: true });
        wx.showLoading({ title: '发送中…', mask: true });
        chatApi.upload(filePath, this.data.groupId, 'image').then(function (up) {
            return chatApi.send({ groupId: self.data.groupId, type: 'image', fileID: up.fileID });
        }).then(function (res) {
            wx.hideLoading();
            self.setData({ sending: false });
            if (res.data && res.data.message) self.appendMessage(res.data.message);
        }).catch(function (e) {
            wx.hideLoading();
            self.setData({ sending: false });
            wx.showToast({ title: e.message, icon: 'none' });
        });
    },

    /** 点击图片气泡全屏预览 */
    previewImage: function (e) {
        var url = e.currentTarget.dataset.url;
        var urls = (this.data.messages || []).filter(function (m) { return m.type === 'image' && m.fileID; })
            .map(function (m) { return m.fileID; });
        if (urls.indexOf(url) === -1) urls.unshift(url);
        wx.previewImage({ current: url, urls: urls });
    },

    /* ==================== 语音消息 ==================== */

    /** 初始化录音管理器：松手 stop 后自动上传并发送 */
    initRecorder: function () {
        var self = this;
        this.recorderManager = wx.getRecorderManager();
        this.recorderManager.onStart(function () {
            self.recordStartAt = Date.now();
            self.setData({ recording: true, recordCancel: false, recordSec: 0 });
            self.recordTimer = setInterval(function () {
                self.setData({ recordSec: Math.floor((Date.now() - self.recordStartAt) / 1000) });
            }, 500);
        });
        this.recorderManager.onStop(function (res) {
            self.clearRecordTimer();
            var duration = res && res.duration ? res.duration : (Date.now() - (self.recordStartAt || Date.now()));
            var cancel = self.data.recordCancel;
            self.setData({ recording: false, recordCancel: false, recordSec: 0 });
            if (cancel) { wx.showToast({ title: '已取消', icon: 'none' }); return; }
            if (duration < 800) { wx.showToast({ title: '说话时间太短', icon: 'none' }); return; }
            self.sendVoice(res.tempFilePath, duration);
        });
        this.recorderManager.onError(function (err) {
            self.clearRecordTimer();
            self.setData({ recording: false, recordCancel: false, recordSec: 0 });
            var msg = (err && err.errMsg) || '';
            if (msg.indexOf('auth') !== -1 || msg.indexOf('deny') !== -1) {
                wx.showModal({
                    title: '需要麦克风权限',
                    content: '请开启录音权限后再发送语音消息',
                    confirmText: '去设置',
                    success: function (r) { if (r.confirm) wx.openSetting(); },
                });
            } else {
                wx.showToast({ title: '录音失败，请重试', icon: 'none' });
            }
        });
    },

    clearRecordTimer: function () {
        if (this.recordTimer) { clearInterval(this.recordTimer); this.recordTimer = null; }
    },

    /** 按住开始录音：先请求 scope.record */
    startRecord: function (e) {
        var self = this;
        this.wantStop = false;
        this.recordStartY = (e && e.touches && e.touches[0]) ? e.touches[0].clientY : 0;
        if (this.data.recording || this.data.sending) return;
        this.setData({ showMore: false, audioTip: '' });
        wx.getSetting({
            success: function (s) {
                if (s.authSetting && s.authSetting['scope.record'] === false) {
                    wx.showModal({
                        title: '需要麦克风权限',
                        content: '群聊语音输入需要开启录音权限，是否去设置？',
                        confirmText: '去设置',
                        success: function (r) { if (r.confirm) wx.openSetting(); },
                    });
                    return;
                }
                if (s.authSetting && s.authSetting['scope.record']) {
                    self.doStartRecord();
                } else {
                    wx.authorize({
                        scope: 'scope.record',
                        success: function () { self.doStartRecord(); },
                        fail: function () {
                            wx.showModal({
                                title: '需要麦克风权限',
                                content: '请允许使用麦克风以发送语音消息',
                                confirmText: '去设置',
                                success: function (r) { if (r.confirm) wx.openSetting(); },
                            });
                        },
                    });
                }
            },
            fail: function () { self.doStartRecord(); },
        });
    },

    /** 实际调用录音管理器 */
    doStartRecord: function () {
        try {
            this.recorderManager.start({
                duration: 60000,
                format: 'mp3',
                sampleRate: 44100,
                numberOfChannels: 1,
                encodeBitRate: 96000,
            });
        } catch (e) {
            wx.showToast({ title: '无法启动录音', icon: 'none' });
        }
        // 首次授权弹窗期间用户已松手：延迟补一次 stop，避免录音卡住
        var self = this;
        if (this.wantStop) {
            setTimeout(function () {
                if (self.data.recording) {
                    try { self.recorderManager.stop(); } catch (e) { /* 忽略 */ }
                }
            }, 80);
        }
    },

    /** 手指上滑取消发送（对齐微信交互） */
    onRecordMove: function (e) {
        if (!this.data.recording) return;
        var y = e.touches && e.touches[0] && e.touches[0].clientY;
        if (typeof y === 'number' && this.recordStartY && this.recordStartY - y > 80) {
            this.setData({ recordCancel: true });
        } else {
            this.setData({ recordCancel: false });
        }
    },

    /** 松手结束录音 */
    stopRecord: function () {
        if (!this.data.recording) {
            // 授权弹窗尚未结束时就松手，标记待停止
            this.wantStop = true;
            return;
        }
        try { this.recorderManager.stop(); } catch (e) { this.clearRecordTimer(); }
    },

    /** 上传语音并发送 */
    sendVoice: function (filePath, duration) {
        var self = this;
        if (this.data.sending) return;
        this.setData({ sending: true });
        wx.showLoading({ title: '发送中…', mask: true });
        chatApi.upload(filePath, this.data.groupId, 'voice').then(function (up) {
            return chatApi.send({
                groupId: self.data.groupId,
                type: 'voice',
                fileID: up.fileID,
                duration: duration,
            });
        }).then(function (res) {
            wx.hideLoading();
            self.setData({ sending: false });
            if (res.data && res.data.message) self.appendMessage(res.data.message);
        }).catch(function (e) {
            wx.hideLoading();
            self.setData({ sending: false });
            wx.showToast({ title: e.message, icon: 'none' });
        });
    },

    /** 点击语音气泡播放/暂停 */
    playVoice: function (e) {
        var seq = Number(e.currentTarget.dataset.seq);
        var url = e.currentTarget.dataset.url;
        if (!url) return;
        if (this.data.playingSeq === seq) {
            this.stopAudio();
            return;
        }
        this.stopAudio();
        this.setData({ playingSeq: seq, audioTip: '' });
        this.audioCtx.src = url;
        this.audioCtx.play();
    },

    stopAudio: function () {
        if (this.audioCtx) {
            try { this.audioCtx.stop(); } catch (e) { /* 忽略 */ }
        }
        if (this.data.playingSeq) this.setData({ playingSeq: 0 });
    },

    /* ==================== 成员与群管理 ==================== */

    toggleMembers: function () {
        this.setData({ showMembers: !this.data.showMembers, showMore: false, inviteOpen: false });
    },

    /** 打开邀请好友面板：拉取好友列表并过滤已在群内的人 */
    openInvite: function () {
        var self = this;
        var inGroup = ((this.data.group && this.data.group.members) || []).map(function (m) { return m.openid; });
        cloudApi.list().then(function (res) {
            var list = ((res.data && res.data.list) || []).filter(function (f) {
                return inGroup.indexOf(f.openid) === -1;
            }).map(function (f) {
                return Object.assign({}, f, { _checked: false });
            });
            self.setData({ inviteFriends: list, inviteOpen: true, inviteMsg: '' });
        }).catch(function (e) {
            wx.showToast({ title: e.message, icon: 'none' });
        });
    },

    closeInvite: function () {
        this.setData({ inviteOpen: false, inviteMsg: '' });
    },

    toggleInviteFriend: function (e) {
        var openid = e.currentTarget.dataset.openid;
        var friends = (this.data.inviteFriends || []).map(function (f) {
            if (f.openid === openid) f._checked = !f._checked;
            return f;
        });
        this.setData({ inviteFriends: friends });
    },

    submitInvite: function () {
        var self = this;
        var picked = (this.data.inviteFriends || []).filter(function (f) { return f._checked; })
            .map(function (f) { return f.openid; });
        if (picked.length === 0) { this.setData({ inviteMsg: '请先勾选好友' }); return; }
        chatApi.invite(this.data.groupId, picked).then(function (res) {
            self.setData({ inviteOpen: false, inviteMsg: '' });
            wx.showToast({ title: '已邀请 ' + (res.data.added || picked.length) + ' 人', icon: 'success' });
            self.pullMessages(true);
        }).catch(function (e) {
            self.setData({ inviteMsg: e.message });
        });
    },

    /** 退出群聊 / 解散群聊 */
    leaveGroup: function () {
        var self = this;
        var isOwner = !!(this.data.group && this.data.group.isOwner);
        wx.showModal({
            title: isOwner ? '解散群聊' : '退出群聊',
            content: isOwner ? '解散后群内消息会被清除，确定解散吗？' : '退出后将不再收到该群消息，确定退出吗？',
            confirmColor: '#c0392b',
            success: function (r) {
                if (!r.confirm) return;
                var req = isOwner ? chatApi.dismiss(self.data.groupId) : chatApi.leave(self.data.groupId);
                req.then(function () {
                    wx.showToast({ title: isOwner ? '已解散' : '已退出', icon: 'success' });
                    setTimeout(function () {
                        wx.navigateBack({ fail: function () { wx.redirectTo({ url: '/pages/chats/chats' }); } });
                    }, 500);
                }).catch(function (e) {
                    wx.showToast({ title: e.message, icon: 'none' });
                });
            },
        });
    },
});
