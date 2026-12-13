/**
 * 小程序入口
 * ============================================================
 * 架构：本地为主 + 启动登录门禁。
 *   - 启动先经 pages/login 登录（微信官方 wx.login 拿 code，仅作本机标识，不上传）。
 *   - 登录态、行程、灵感、方案等全部存本机 utils/local-store.js，零后端、不上传数据。
 *   - 不依赖 WorkBuddy 云端 SDK：走"自己 AppID 正式发布"路线时，云端会话不可用，
 *     因此登录改为本地建档，任何 AppID 均可发布。
 *
 * 依赖：utils/local-store.js（唯一数据入口）。
 */
var store = require('./utils/local-store');
var LOGIN_KEY = 'tongxing-login-flag';   // 登录态标记（本地 Storage）

App({
    globalData: {
        appName: '同行旅行助手',
    },

    onLaunch: function () {
        var st = store.getState();
        store.flush();
        this.globalData.state = st;

        // 云开发仅用于"好友"功能；初始化失败不影响本地旅行功能。
        // traceUser 便于在云开发控制台按用户排查；env 用调用方当前环境。
        if (wx.cloud) {
            try {
                wx.cloud.init({ traceUser: true });
            } catch (e) {
                // 未开通云环境时静默失败，好友页会给出明确提示
            }
        }
    },

    /** 读取本地状态（页面统一走这里，避免各自 require 造成句柄不一致） */
    getState: function () {
        return store.getState();
    },

    /** 保存状态（patch 合入 + 防抖落盘） */
    save: function (patch) {
        return store.save(patch);
    },

    /** 是否已登录：状态里的 auth.loggedIn 为准 */
    isLoggedIn: function () {
        var st = store.getState();
        return !!(st.auth && st.auth.loggedIn);
    },

    /**
     * 本地登录建档：wx.login 的 code 仅作本机凭证，不上传、不换 openid。
     * @param {object} o {code, name, city, guest}
     */
    doLogin: function (o) {
        o = o || {};
        var name = String(o.name || '旅行者').slice(0, 12);
        var city = o.city || '杭州';
        var st = store.getState();
        st.profile = { name: name, emoji: (st.profile && st.profile.emoji) || '🧳' };
        st.settings = st.settings || {};
        st.settings.defaultCity = city;
        st.auth = {
            loggedIn: true,
            code: o.code || '',
            guest: !!o.guest,
            loginAt: new Date().toISOString(),
        };
        try { wx.setStorageSync(LOGIN_KEY, 1); } catch (e) { /* 忽略 */ }
        store.save({ profile: st.profile, settings: st.settings, auth: st.auth });
        return st.profile;
    },

    /** 退出登录：仅清登录态，业务数据保留 */
    logout: function () {
        var st = store.getState();
        st.auth = { loggedIn: false, code: '', guest: false, loginAt: '' };
        try { wx.removeStorageSync(LOGIN_KEY); } catch (e) { /* 忽略 */ }
        store.save({ auth: st.auth });
    },

    /** 本地身份：修改名字/头像，仅存本机 */
    setProfile: function (name, emoji) {
        var st = store.getState();
        st.profile = {
            name: String(name || '旅行者').slice(0, 12),
            emoji: emoji || st.profile.emoji || '🧳',
        };
        store.save({ profile: st.profile });
        return st.profile;
    },
});
