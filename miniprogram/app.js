/**
 * 小程序入口（后端职责：会话与启动参数）
 *
 * 新增：微信分享邀请的启动参数兜底。
 * 好友页可从 onLoad(options) 读到分享卡片带的 invite；部分客户端在打开
 * tabBar 页面时可能丢失页面级 query，因此 App 层的 onLaunch / onShow 也解析
 * 一次启动参数并写入 globalData.pendingInvite，由好友页 applyInvite() 消费。
 *
 * 这里刻意不 require friends-store，避免 App 初始化阶段过早触发云 SDK 装配；
 * 同行号规范化用与 friends-store.normalizeCode 完全一致的规则内联实现。
 */
const { cloud } = require('./utils/cloud');

function normalizeCode(v) {
    return String(v || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 9);
}

App({
    globalData: {
        appName: '同行旅行助手',
        pendingInvite: null,   // 微信分享邀请：{ code, from }，好友页消费后清空
    },

    onLaunch(options) {
        this.captureInvite(options);
    },

    onShow(options) {
        this.captureInvite(options);
    },

    /** 从启动/前台参数里捕获 invite，写入 globalData 供好友页使用 */
    captureInvite(options) {
        const q = options && options.query;
        if (!q || !q.invite) return;
        const code = normalizeCode(q.invite);
        if (!code || code.length < 5) return;
        this.globalData.pendingInvite = {
            code,
            from: String(q.from || '').slice(0, 12),
        };
    },

    // 会话缓存：登录/退出后由页面调用 resetSession() 重置
    ensureSession() {
        if (!this.sessionPromise) {
            this.sessionPromise = cloud.auth.getSession();
        }
        return this.sessionPromise;
    },
    resetSession() {
        this.sessionPromise = null;
    },
});
