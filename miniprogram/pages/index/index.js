/**
 * 小程序「今日」页（前端角色负责）——登录入口 + 今日计划完整版。
 * 三种登录态：checking（会话检查中）/ signed-out（未登录）/ signed-in（已登录）。
 * 本页是 tabBar 页面，也是唯一的登录入口；其他 tab 页在 onShow 中做登录守卫，
 * 未登录时 switchTab 回到本页。
 */
const { cloud } = require('../../utils/cloud');
const { plans } = require('../../utils/plan-store');
const friendsStore = require('../../utils/friends-store');

/**
 * 取当天日期字符串（YYYY-MM-DD），用作新增安排的默认值。
 * 注意：使用本机时区，与云端 plan_date 字符串口径一致。
 * @returns {string} 今天的日期
 */
function todayStr() {
    const d = new Date();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
}

Page({
    data: {
        authState: 'checking', // checking | signed-out | signed-in
        user: null,
        loginError: '',
        loggingIn: false,
        plans: [],
        loadingList: false,
        listError: '',
        formContent: '',
        formTime: '09:00',
        formDate: '',
        saving: false,
        savingMsg: '',
        incomingCount: 0,
        viewMode: 'today',   // today 仅今天 / all 全部日期
        allGroups: [],
        allTotal: 0,
        allDone: 0,
    },

    onShow() {
        this.restore();
    },

    /**
     * 恢复会话并加载数据。每次 onShow 都会执行（含登录后、切 tab 返回）。
     * 会话由 app.ensureSession() 统一维护（含云端校验与本机缓存）。
     * 未登录时清空列表数据，避免上一账号的安排残留。
     */
    async restore() {
        this.setData({ authState: 'checking', loginError: '' });
        try {
            const { data: session, error } = await getApp().ensureSession();
            if (error || !session) {
                getApp().resetSession();
                this.setData({ authState: 'signed-out', user: null, plans: [], allGroups: [], incomingCount: 0 });
                return;
            }
            this.setData({
                authState: 'signed-in',
                user: session.user || null,
                formDate: this.data.formDate || todayStr(),
            });
            await this.loadPlans();
            this.prefetchIncoming();
        } catch (e) {
            getApp().resetSession();
            this.setData({ authState: 'signed-out', user: null, plans: [] });
        }
    },

    // 微信一键授权登录：wx.login 静默获取 code，换取 WorkBuddy 会话
    onWechatLogin() {
        if (this.data.loggingIn) return;
        this.setData({ loggingIn: true, loginError: '' });
        wx.login({
            success: ({ code }) => {
                let appid = '';
                try {
                    appid = wx.getAccountInfoSync().miniProgram.appId;
                } catch (e) {
                    appid = '';
                }
                cloud.auth
                    .signInWithWechat(code, appid)
                    .then(({ data: session, error }) => {
                        this.setData({ loggingIn: false });
                        if (error) {
                            this.setData({ loginError: error.message || '微信登录失败，请重试' });
                            return;
                        }
                        getApp().resetSession();
                        this.restore();
                    })
                    .catch(() => {
                        this.setData({
                            loggingIn: false,
                            loginError: '微信登录失败，请重试',
                        });
                    });
            },
            fail: (err) => {
                console.error('[WorkBuddy Cloud] login failed', JSON.stringify({
                    stage: 'wx.login',
                    message: err && err.errMsg ? err.errMsg : 'wx.login 调用失败',
                }));
                this.setData({ loggingIn: false, loginError: '微信登录失败，请重试' });
            },
        });
    },

    goFriends() {
        wx.switchTab({ url: '/pages/friends/friends' });
    },

    // 预取「收到的申请」数量，用于首页角标；失败静默（好友页会再报错）
    async prefetchIncoming() {
        try {
            const d = await friendsStore.loadAll();
            this.setData({ incomingCount: Array.isArray(d.incoming) ? d.incoming.length : 0 });
        } catch (e) { /* 静默 */ }
    },

    async signOut() {
        try {
            await cloud.auth.signOut();
        } catch (e) { /* 退出失败也按未登录处理 */ }
        getApp().resetSession();
        this.restore();
    },

    /**
     * 拉取全部安排，并派生两套视图数据：
     *   - plans：仅今天的安排（「今天」模式）
     *   - allGroups：按日期分组（「全部日期」模式），未来日期在前、过去日期在后，
     *     同日内按时间升序；今天/过期带标记供模板高亮。
     * 统计 allTotal / allDone 供头部展示。
     * 注意：增删改统一重拉本方法，不在本地拼补丁，避免两套视图索引错位。
     */
    async loadPlans() {
        this.setData({ loadingList: true, listError: '' });
        const { data, error } = await plans.list();
        this.setData({ loadingList: false });
        if (error) {
            this.setData({ listError: error.message || '加载失败，请重试' });
            return;
        }
        const rows = data || [];
        const today = this.fmtToday();
        const todays = rows.filter((p) => p.planDate === today);
        // 全部日期：按日期分组，未来的在前、过去的在后，同日内按时间排序
        const dates = Array.from(new Set(rows.map((p) => p.planDate))).sort();
        dates.sort((a, b) => (a < b ? -1 : 1));
        const future = dates.filter((d) => d >= today);
        const past = dates.filter((d) => d < today).reverse();
        const allGroups = future.concat(past).map((d) => ({
            date: d,
            isToday: d === today,
            isPast: d < today,
            items: rows.filter((p) => p.planDate === d).sort((a, b) => (a.planTime < b.planTime ? -1 : 1)),
        }));
        this.setData({
            plans: todays,
            allGroups,
            allTotal: rows.length,
            allDone: rows.filter((p) => p.done).length,
        });
    },

    fmtToday() {
        const d = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    },

    setViewMode(e) {
        this.setData({ viewMode: e.currentTarget.dataset.mode });
    },

    onContentInput(e) {
        this.setData({ formContent: e.detail.value, savingMsg: '' });
    },

    onTimeChange(e) {
        this.setData({ formTime: e.detail.value });
    },

    onDateChange(e) {
        this.setData({ formDate: e.detail.value });
    },

    async addPlan() {
        const content = (this.data.formContent || '').trim();
        if (!content) {
            this.setData({ savingMsg: '请先填写安排内容' });
            return;
        }
        if (this.data.saving) return;
        this.setData({ saving: true, savingMsg: '' });
        const { data, error } = await plans.create({
            content,
            planTime: this.data.formTime,
            planDate: this.data.formDate,
        });
        this.setData({ saving: false });
        if (error) {
            this.setData({ savingMsg: error.message || '保存失败，请重试' });
            return;
        }
        const next = this.data.plans.concat(data && data.id ? [data] : []);
        this.setData({ plans: next, formContent: '', savingMsg: '已保存' });
        await this.loadPlans();
    },

    async toggleDone(e) {
        const { id } = e.currentTarget.dataset;
        const target = this.data.plans.concat(this.data.allGroups.reduce((a, g) => a.concat(g.items), []))
            .find((p) => String(p.id) === String(id));
        if (!target || this.data.saving) return;
        const { data, error } = await plans.update(id, { done: !target.done });
        if (error || !data || !data.id) {
            wx.showToast({ title: (error && error.message) || '修改失败', icon: 'none' });
            return;
        }
        await this.loadPlans();
    },

    editPlan(e) {
        const { id } = e.currentTarget.dataset;
        const target = this.data.plans.concat(this.data.allGroups.reduce((a, g) => a.concat(g.items), []))
            .find((p) => String(p.id) === String(id));
        if (!target) return;
        wx.showModal({
            title: '修改安排',
            editable: true,
            placeholderText: target.content,
            content: target.content,
            success: async (res) => {
                if (!res.confirm) return;
                const content = (res.content || '').trim();
                if (!content || content === target.content) return;
                const { data, error } = await plans.update(id, { content });
                if (error || !data || !data.id) {
                    wx.showToast({ title: (error && error.message) || '修改失败', icon: 'none' });
                    return;
                }
                await this.loadPlans();
            },
        });
    },

    removePlan(e) {
        const { id } = e.currentTarget.dataset;
        if (!id) return;
        wx.showModal({
            title: '删除安排',
            content: '确定删除这条安排吗？',
            success: async (res) => {
                if (!res.confirm) return;
                const { error } = await plans.remove(id);
                if (error) {
                    wx.showToast({ title: error.message || '删除失败', icon: 'none' });
                    return;
                }
                await this.loadPlans();
            },
        });
    },
});
