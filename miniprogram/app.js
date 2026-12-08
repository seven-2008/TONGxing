/**
 * 小程序入口（后端职责：会话与启动参数）
 *
 * 微信分享邀请的启动参数兜底。好友页可从 onLoad(options) 读到分享卡片带的
 * invite / from / auto；部分客户端在打开 tabBar 页面时可能丢失页面级 query，
 * 因此 App 层的 onLaunch / onShow 也解析一次启动参数并写入
 * globalData.pendingInvite，由好友页 applyInvite() 消费。
 *
 * auto=1 表示「一键自动成为好友」邀请：对方确认后由云端一次 RPC 双向建立关系，
 * 分享者无需再点「同意」。微信不开放好友关系链，本文件不读取任何通讯录数据。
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
        pendingInvite: null,   // 微信分享邀请：{ code, from, auto }
        consumedInvite: '',    // 已成功处理的邀请同行号，防止从后台恢复时被 onShow 重复捞回
    },

    onLaunch(options) {
        this.captureInvite(options);
    },

    onShow(options) {
        this.captureInvite(options);
    },

    /**
     * 从启动 / 前台参数里捕获 invite，写入 globalData 供好友页使用。
     * auto 以字符串 '1' 判定，兼容不同客户端把 query 值转成数字的情况。
     */
    captureInvite(options) {
        const q = options && options.query;
        if (!q || !q.invite) return;
        const code = normalizeCode(q.invite);
        if (!code || code.length < 5) return;
        // 已成功处理过的邀请不再重复捞回，避免弹出重复的确认框
        if (code === this.globalData.consumedInvite) return;
        this.globalData.pendingInvite = {
            code,
            from: String(q.from || '').slice(0, 12),
            auto: String(q.auto || '') === '1',
        };
    },

    /**
     * 邀请处理成功后由好友页调用：清掉待处理邀请并登记已消费，
     * 避免小程序切到后台再回前台时 onShow 又把同一张卡片解析出来。
     */
    markInviteConsumed(code) {
        this.globalData.consumedInvite = code;
        const inv = this.globalData.pendingInvite;
        if (inv && inv.code === code) {
            this.globalData.pendingInvite = null;
        }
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
