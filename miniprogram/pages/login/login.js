/**
 * 启动登录页
 * ============================================================
 * 需求：小程序一进去先登录（对应旧版"微信一键授权登录"的体验），
 *       但走"自己 AppID 正式发布"路线——故不使用 WorkBuddy 云端会话，
 *       改用微信官方 wx.login 获取 code 作为本机登录标识，纯本地建档。
 *
 * 边界说明：
 *   - wx.login 是微信官方能力，真机上返回真实 code；本版本不把 code 发给任何服务器，
 *     只在本地保存为登录凭证（不换取 openid，无后端）。
 *   - 昵称、常驻城市由用户本机填写；默认城市写入 local-store.settings.defaultCity，
 *     供方案页/城市页作为初始值（对应"自动定位"需求，以手动选城市替代）。
 *   - 不读取好友、头像、手机号；数据只存本机。
 *
 * 依赖：utils/local-store.js、utils/city-profiles.js、app.doLogin/logout/isLoggedIn。
 */
var cityProfiles = require('../../utils/city-profiles');

Page({
    data: {
        loggedIn: false,
        profile: { name: '旅行者', emoji: '🧳' },
        nickName: '',
        cityList: [],
        defaultCity: '杭州',
        defaultCityIndex: 0,
        loggingIn: false,
        loginError: '',
    },

    onLoad: function () {
        var app = getApp();
        var st = app.getState();
        var list = cityProfiles.listCities();
        var city = (st.settings && st.settings.defaultCity) || '杭州';
        var idx = list.indexOf(city);
        if (idx < 0) idx = 0;
        this.setData({
            loggedIn: app.isLoggedIn(),
            profile: st.profile || this.data.profile,
            nickName: st.profile && st.profile.name && st.profile.name !== '旅行者' ? st.profile.name : '',
            cityList: list,
            defaultCity: list[idx],
            defaultCityIndex: idx,
        });
    },

    onNickInput: function (e) {
        this.setData({ nickName: e.detail.value });
    },

    onCityChange: function (e) {
        var idx = parseInt(e.detail.value, 10);
        this.setData({ defaultCityIndex: idx, defaultCity: this.data.cityList[idx] });
    },

    // 微信一键登录：wx.login 拿 code → 本地建档 → 进入主界面
    onWechatLogin: function () {
        var self = this;
        if (this.data.loggingIn) return;
        this.setData({ loggingIn: true, loginError: '' });
        wx.login({
            success: function (res) {
                var code = res && res.code ? res.code : '';
                if (!code) {
                    self.setData({ loggingIn: false, loginError: '微信授权未返回凭证，请重试或用游客体验' });
                    return;
                }
                var name = (self.data.nickName || '').trim() || '旅行者';
                getApp().doLogin({
                    code: code,
                    name: name,
                    city: self.data.defaultCity,
                    guest: false,
                });
                self.enterMain();
            },
            fail: function () {
                self.setData({ loggingIn: false, loginError: '微信登录失败，请重试或用游客体验' });
            },
        });
    },

    // 游客体验：不调 wx.login，本地以"旅行者"身份建档（便于电脑预览/审核体验）
    guestEnter: function () {
        getApp().doLogin({
            code: '',
            name: (this.data.nickName || '').trim() || '旅行者',
            city: this.data.defaultCity,
            guest: true,
        });
        this.enterMain();
    },

    enter: function () { this.enterMain(); },

    enterMain: function () {
        // 若用户是从好友邀请卡片进入且尚未登录，登录后自动回到好友页完成加好友
        var app = getApp();
        var invite = app.globalData && app.globalData.pendingFriendInvite;
        if (invite && invite.code) {
            app.globalData.pendingFriendInvite = null;
            var url = '/pages/friends/friends?inviter=' + encodeURIComponent(invite.code)
                + '&from=' + encodeURIComponent(invite.from || '一位好友');
            wx.reLaunch({ url: url });
            return;
        }
        wx.reLaunch({ url: '/pages/home/home' });
    },

    logout: function () {
        var self = this;
        wx.showModal({
            title: '退出登录',
            content: '退出后需重新登录；本机数据不会删除。确定退出？',
            success: function (r) {
                if (!r.confirm) return;
                getApp().logout();
                self.setData({ loggedIn: false });
            },
        });
    },
});
