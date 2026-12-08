const { cloud } = require('./utils/cloud');

App({
    globalData: {
        appName: '同行旅行助手',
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
