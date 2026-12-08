Page({
    data: {
        authState: 'checking',
        user: null,
        code: '',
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
            const me = require('../../utils/friends-store').ensureIdentity();
            this.setData({ authState: 'signed-in', user: session.user || null, code: me.code });
        } catch (e) {
            wx.switchTab({ url: '/pages/index/index' });
        }
    },

    go(e) {
        wx.navigateTo({ url: e.currentTarget.dataset.url });
    },

    async signOut() {
        const { cloud } = require('../../utils/cloud');
        try {
            await cloud.auth.signOut();
        } catch (e) { /* 退出失败也按未登录处理 */ }
        getApp().resetSession();
        wx.switchTab({ url: '/pages/index/index' });
    },
});
