/**
 * 同行好友页（前端职责）
 *
 * 微信分享邀请（auto=1）：把原来「输入同行号 → 发送申请 → 对方点同意」三步
 * 压缩成「点开卡片 → 一次确认 → 双方自动成为好友」。云端由第 8 个安全函数
 * tx_friend_join_by_invite 原子完成双向建好友，分享者无需二次确认。
 *
 * 平台边界（重要）：微信官方不向普通小程序开放好友关系链 / 通讯录接口，
 * 无法读取「我的微信好友」并批量自动加好友。本页的「自动」仅作用于
 * 用户主动分享出去的那张卡片：谁点开、谁确认，就与谁建立关系。
 * 因此邀请卡片请勿转发到群或给不认识的人，避免误加陌生人。
 *
 * 其余能力：生成同行清单、复制邀请文案、手动输同行号发申请（兼容旧流程）。
 *
 * 依赖：
 *   - utils/friends-store.js（云端 RPC）
 *   - getApp().ensureSession() / markInviteConsumed()（登录态与邀请去重）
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
    // 页面实例级标记（不进 data）：同一张邀请卡片只自动弹一次确认框，
    // 用户取消后仍可点页面上的「一键成为好友」按钮再次触发。
    _promptedInvite: '',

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

        // ---------- 微信分享邀请 ----------
        inviteCode: '',      // 从分享卡片带进来的邀请人同行号
        inviteFrom: '',      // 邀请人名字
        autoInvite: false,   // 是否为「一键自动成为好友」邀请（auto=1）
        joining: false,      // 正在建立好友关系（防止重复点击）
        shareMsg: '',        // 分享 / 邀请操作的提示文案
    },

    /**
     * 解析分享参数。tabBar 页面作为分享目标时，多数客户端把 query 传进 onLoad；
     * 这里把邀请存入 globalData，确保中途跳转登录页再回来仍能恢复。
     * 若该邀请已成功处理过（consumedInvite），不再重复写入。
     */
    onLoad(options) {
        const q = options || {};
        const code = store.normalizeCode(q.invite || '');
        const from = String(q.from || '').slice(0, 12);
        const app = getApp();
        if (code && code.length >= 5 && code !== app.globalData.consumedInvite) {
            app.globalData.pendingInvite = {
                code,
                from,
                auto: String(q.auto || '') === '1',
            };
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
     * 分享给微信好友 / 群时的卡片内容。
     * auto=1 表示对方点开后走「一键自动成为好友」流程，无需再输号、无需我方确认。
     * 不传 imageUrl，交由微信自动截取当前页面，避免出现无效图片路径。
     */
    onShareAppMessage() {
        const me = store.ensureIdentity();
        const path = '/pages/friends/friends'
            + `?invite=${encodeURIComponent(me.code)}`
            + `&from=${encodeURIComponent(me.name)}`
            + '&auto=1';
        return {
            title: `${me.name} 邀请你一键成为同行好友`,
            path,
        };
    },

    /**
     * 把 globalData 里的邀请落到页面：填号 + 显示来源 + 自动邀请时弹一次确认。
     * 自己打开自己的卡片直接消掉，不产生任何关系变更。
     */
    applyInvite() {
        const app = getApp();
        const inv = app.globalData && app.globalData.pendingInvite;
        if (!inv || !inv.code) return;

        const me = store.ensureIdentity();
        if (inv.code === me.code) {
            app.markInviteConsumed(inv.code);
            this.setData({
                inviteCode: '',
                inviteFrom: '',
                autoInvite: false,
                shareMsg: '这是你自己的邀请，无需添加',
            });
            return;
        }

        this.setData({
            inputCode: inv.code,
            inviteCode: inv.code,
            inviteFrom: inv.from || '一位微信好友',
            autoInvite: !!inv.auto,
            shareMsg: '',
        });

        if (inv.auto && this._promptedInvite !== inv.code) {
            this._promptedInvite = inv.code;
            wx.showModal({
                title: '成为同行好友',
                content: `${inv.from || '一位微信好友'} 邀请你成为同行好友。确认后双方立即自动成为好友，无需对方再确认；请勿将邀请卡片转发给不认识的人。`,
                confirmText: '确认添加',
                cancelText: '暂不添加',
                success: (res) => {
                    if (res.confirm) this.joinByInvite();
                },
            });
        }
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

    /**
     * 一键自动成为好友：一次 RPC 完成双向建好友，无需对方点「同意」。
     * 先确保登录态，再调用 friends-store.acceptInvite；成功后标记邀请已消费，
     * 避免小程序切后台再回前台时重复弹出同一张卡片。
     */
    async joinByInvite() {
        const code = this.data.inviteCode;
        if (!code || this.data.joining) return;
        const me = store.ensureIdentity();
        if (code === me.code) {
            this.setData({ shareMsg: '不能添加自己为好友' });
            return;
        }

        this.setData({ joining: true, shareMsg: '' });
        try {
            const { data: session, error } = await getApp().ensureSession();
            if (error || !session) {
                this.setData({ joining: false, shareMsg: '请先登录，再接受邀请' });
                return;
            }
        } catch (e) {
            this.setData({ joining: false, shareMsg: '登录态已失效，请重新进入小程序' });
            return;
        }

        const { data, error } = await store.acceptInvite(code);
        this.setData({ joining: false });
        if (error) {
            this.setData({ shareMsg: '添加失败：' + (error.message || '请稍后再试') });
            return;
        }

        getApp().markInviteConsumed(code);
        wx.showToast({ title: data || '已成为好友', icon: 'none' });
        this.setData({
            inputCode: '',
            inviteCode: '',
            inviteFrom: '',
            autoInvite: false,
            sendMsg: '',
        });
        await this.refresh();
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
        const text = `我在用「同行旅行助手」，加我成为同行好友吧！点开我分享的小程序卡片并确认，双方就会自动成为好友；也可以打开「好友」页输入我的同行号 ${me.code} 发送申请。`;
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

    /** 手动输号发申请（兼容旧流程，仍需对方点「同意」） */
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
        const app = getApp();
        if (this.data.inviteCode && this.data.inviteCode === to) {
            app.markInviteConsumed(to);
        } else {
            app.globalData.pendingInvite = null;
        }
        wx.showToast({ title: data || '已发送申请', icon: 'none' });
        this.setData({ inputCode: '', inviteCode: '', inviteFrom: '', autoInvite: false, sendMsg: '' });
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
