/**
 * 同行好友页（前端职责）
 *
 * 在原有「同行号 + 申请/好友列表」基础上新增微信分享能力：
 *   1. 分享邀请卡片给微信好友/群：卡片携带我的同行号，对方点开后自动填入输入框，
 *      一键发送好友申请，打通 tx_friend_send 流程。
 *   2. 生成同行好友清单：由我主动生成并复制文本，可粘贴发给微信好友。
 *
 * 平台边界：微信不开放好友列表 / 通讯录接口，因此无法直接读取微信好友。
 * 本页只做「用户主动发起的分享」，不静默获取任何微信关系链数据。
 *
 * 依赖：utils/friends-store.js（云端 RPC）、getApp().ensureSession()（登录态）
 */
const store = require('../../utils/friends-store');

function fmtTime(t) {
    try {
        const d = new Date(t);
        const pad = (n) => String(n).padStart(2, '0');
        return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    } catch (e) {
        return '';
    }
}

function decorate(rows, kind) {
    return (rows || []).map((r, i) => ({
        ...r,
        _idx: i,
        _time: fmtTime(r.created_at),
        _avatar: kind === 'friend' ? (r.emoji || '🧳') : ((r.from_name || r.to_code || '旅')[0] || '旅'),
    }));
}

Page({
    data: {
        code: '',
        name: '旅行者',
        emoji: '🧳',
        loading: true,
        err: '',
        reqErr: '',
        incoming: [],
        outgoing: [],
        friends: [],
        inputCode: '',
        sending: false,
        sendMsg: '',

        // ---------- 微信分享 ----------
        inviteCode: '',      // 从分享卡片带进来的邀请人同行号
        inviteFrom: '',      // 邀请人名字（分享卡片携带）
        shareMsg: '',        // 分享/清单操作的提示文案
    },

    /**
     * 解析分享参数。tabBar 页面作为分享目标时，多数客户端会把 query 传进 onLoad；
     * 这里把邀请存入 globalData，确保中途跳转登录页再回来仍能恢复。
     */
    onLoad(options) {
        const q = options || {};
        const code = store.normalizeCode(q.invite || '');
        const from = String(q.from || '').slice(0, 12);
        if (code && code.length >= 5) {
            getApp().globalData.pendingInvite = { code, from };
        }
        // 开启右上角转发（withShareTicket 仅影响群分享，不影响单聊）
        if (wx.showShareMenu) {
            wx.showShareMenu({ withShareTicket: true });
        }
    },

    onShow() {
        this.applyInvite();
        this.restore();
    },

    /**
     * 分享给微信好友/群时的卡片内容。
     * 注意：不传 imageUrl，交由微信自动截取当前页面，避免出现无效图片路径。
     */
    onShareAppMessage() {
        const me = store.ensureIdentity();
        return {
            title: `${me.name} 邀请你成为同行好友`,
            path: `/pages/friends/friends?invite=${encodeURIComponent(me.code)}&from=${encodeURIComponent(me.name)}`,
        };
    },

    /** 把 globalData 里的邀请落到页面：自动填号 + 显示来源提示 */
    applyInvite() {
        const app = getApp();
        const inv = app.globalData && app.globalData.pendingInvite;
        if (!inv || !inv.code) return;

        const me = store.ensureIdentity();
        if (inv.code === me.code) {
            // 自己打开自己的分享卡片，不产生自申请
            app.globalData.pendingInvite = null;
            this.setData({ inviteCode: '', inviteFrom: '', shareMsg: '这是你自己的邀请，无需添加' });
            return;
        }
        this.setData({
            inputCode: inv.code,
            inviteCode: inv.code,
            inviteFrom: inv.from || '一位微信好友',
            shareMsg: '',
        });
    },

    async restore() {
        try {
            const { data: session, error } = await getApp().ensureSession();
            if (error || !session) {
                wx.switchTab({ url: '/pages/index/index' });
                return;
            }
        } catch (e) {
            wx.switchTab({ url: '/pages/index/index' });
            return;
        }
        await this.refresh();
    },

    async refresh() {
        this.setData({ loading: true, err: '' });
        const d = await store.loadAll();
        this.setData({
            loading: false,
            code: d.me.code,
            name: d.me.name,
            emoji: d.me.emoji,
            err: d.err || '',
            reqErr: d.reqErr || '',
            incoming: decorate(d.incoming, 'in'),
            outgoing: decorate(d.outgoing, 'out'),
            friends: decorate(d.friends, 'friend'),
        });
    },

    onCodeInput(e) {
        const v = store.normalizeCode(e.detail.value);
        this.setData({ inputCode: v, sendMsg: '' });
        return v;
    },

    copyCode() {
        wx.setClipboardData({
            data: this.data.code,
            success: () => wx.showToast({ title: '同行号已复制', icon: 'success' }),
        });
    },

    /** 复制一段邀请文案，用户可自行粘贴到微信聊天 */
    copyInvite() {
        const me = store.ensureIdentity();
        const text = `我在用「同行旅行助手」，加我成为同行好友吧！我的同行号：${me.code}。打开小程序「好友」页，输入这个号发送申请即可。`;
        wx.setClipboardData({
            data: text,
            success: () => this.setData({ shareMsg: '邀请文案已复制，可粘贴发给微信好友' }),
        });
    },

    /**
     * 生成同行好友清单并复制。由用户主动触发，清单只含名字与同行号，
     * 不含任何微信关系链数据；文案自带提示，避免被误认为是自动抓取。
     */
    shareFriendList() {
        const friends = this.data.friends || [];
        if (friends.length === 0) {
            this.setData({ shareMsg: '还没有同行好友，先添加后再生成清单' });
            return;
        }
        const me = store.ensureIdentity();
        const lines = friends.map((f, i) => `${i + 1}. ${f.name || '旅行者'}（${f.code}）`);
        const text = [
            `【同行好友清单 · ${me.name}】`,
            ...lines,
            `共 ${friends.length} 位。此清单由我主动生成，可粘贴发给微信好友。`,
        ].join('\n');
        wx.setClipboardData({
            data: text,
            success: () => this.setData({ shareMsg: '同行清单已复制，可粘贴发给微信好友' }),
        });
    },

    editName() {
        wx.showModal({
            title: '修改我的名字',
            editable: true,
            placeholderText: this.data.name,
            content: this.data.name,
            success: async (res) => {
                if (!res.confirm) return;
                const name = (res.content || '').trim().slice(0, 12) || '旅行者';
                const me = store.ensureIdentity();
                me.name = name;
                store.saveIdentity(me);
                this.setData({ name });
                await this.refresh();
            },
        });
    },

    async sendRequest() {
        const to = this.data.inputCode;
        if (this.data.sending) return;
        if (!to || to.length < 5) {
            this.setData({ sendMsg: '请输入完整的同行号' });
            return;
        }
        if (to === this.data.code) {
            this.setData({ sendMsg: '这是你自己的同行号' });
            return;
        }
        this.setData({ sending: true, sendMsg: '' });
        const me = store.ensureIdentity();
        const { data, error } = await store.sendRequest(me, to);
        this.setData({ sending: false });
        if (error) {
            this.setData({ sendMsg: '发送失败：' + (error.message || '请稍后再试') });
            return;
        }
        // 邀请流程结束：清掉待处理邀请，避免下次进入重复提示
        getApp().globalData.pendingInvite = null;
        wx.showToast({ title: data || '已发送申请', icon: 'none' });
        this.setData({ inputCode: '', inviteCode: '', inviteFrom: '', sendMsg: '' });
        await this.refresh();
    },

    async respondRequest(e) {
        const { id, accept } = e.currentTarget.dataset;
        const me = store.ensureIdentity();
        const { data, error } = await store.respond(id, me.code, accept === '1');
        if (error) {
            wx.showToast({ title: '操作失败：' + (error.message || '请稍后再试'), icon: 'none' });
            return;
        }
        wx.showToast({ title: data || '已处理', icon: 'none' });
        await this.refresh();
    },

    removeFriend(e) {
        const { code } = e.currentTarget.dataset;
        wx.showModal({
            title: '删除好友',
            content: `将删除你与 ${code} 的好友关系，双方列表都会移除。此操作不会通知对方。`,
            confirmText: '确认删除',
            success: async (res) => {
                if (!res.confirm) return;
                const me = store.ensureIdentity();
                const { error } = await store.removeFriend(me.code, code);
                if (error) {
                    wx.showToast({ title: '删除失败：' + (error.message || '请稍后再试'), icon: 'none' });
                    return;
                }
                wx.showToast({ title: '已删除好友', icon: 'success' });
                await this.refresh();
            },
        });
    },

    goBack() {
        wx.switchTab({ url: '/pages/index/index' });
    },
});
