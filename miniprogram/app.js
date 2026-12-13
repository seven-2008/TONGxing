/**
 * 小程序入口（纯本地架构）
 * ============================================================
 * 对应《同行软件设计方案》：纯本地、零后端、不上传数据。
 * 本文件不再引入 cloud.js，不维护云端会话与微信分享邀请；
 * 仅做本地状态初始化与身份（演示多人切换，全部存本机）。
 *
 * 依赖：utils/local-store.js（唯一数据入口）。
 */
var store = require('./utils/local-store');

App({
    globalData: {
        appName: '同行旅行助手',
    },

    onLaunch: function () {
        // 首次启动即初始化本地全量状态（含老数据补默认值）
        var st = store.getState();
        // 首次落盘，确保快照/导出有内容
        store.flush();
        this.globalData.state = st;
    },

    /** 读取本地状态（页面统一走这里，避免各页各自 require 造成句柄不一致） */
    getState: function () {
        return store.getState();
    },

    /** 保存状态（patch 合入 + 防抖落盘） */
    save: function (patch) {
        return store.save(patch);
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
