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
    },

    onShow() {
        this.restore();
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
        wx.showToast({ title: data || '已发送申请', icon: 'none' });
        this.setData({ inputCode: '', sendMsg: '' });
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
