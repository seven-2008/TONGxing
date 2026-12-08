const { HISTORY_PLANS } = require('../../utils/demo-data');
const { plans } = require('../../utils/plan-store');

function todayStr() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

Page({
    data: {
        realGroups: [],   // 云端真实记录，按日期分组（今天以前）
        realTotal: 0,
        realDone: 0,
        archives: [],     // 预制演示归档
        expanded: '',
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
        await this.load();
    },

    async load() {
        const today = todayStr();
        const { data, error } = await plans.list();
        if (error) {
            wx.showToast({ title: error.message || '加载失败', icon: 'none' });
        }
        const rows = (data || []).filter((p) => p.planDate && p.planDate < today);
        rows.sort((a, b) => (a.planDate < b.planDate ? 1 : -1));
        const map = {};
        rows.forEach((p) => {
            (map[p.planDate] = map[p.planDate] || []).push(p);
        });
        const realGroups = Object.keys(map).map((d) => ({
            date: d,
            items: map[d],
            done: map[d].filter((p) => p.done).length,
        }));
        const archives = HISTORY_PLANS.map((h) => ({ ...h, open: false }));
        this.setData({
            realGroups,
            realTotal: rows.length,
            realDone: rows.filter((p) => p.done).length,
            archives,
        });
    },

    toggleArchive(e) {
        const id = e.currentTarget.dataset.id;
        this.setData({
            archives: this.data.archives.map((a) => ({
                ...a,
                open: a.id === id ? !a.open : a.open,
            })),
        });
    },

    delReal(e) {
        const { id, g, i } = e.currentTarget.dataset;
        wx.showModal({
            title: '删除记录',
            content: '确定删除这条历史安排吗？',
            success: async (res) => {
                if (!res.confirm) return;
                const { error } = await plans.remove(id);
                if (error) {
                    wx.showToast({ title: error.message || '删除失败', icon: 'none' });
                    return;
                }
                const key = `realGroups[${g}].items`;
                const items = this.data.realGroups[g].items.slice();
                items.splice(i, 1);
                const patch = { [key]: items };
                if (items.length === 0) {
                    patch.realGroups = this.data.realGroups.filter((x, gi) => gi !== Number(g));
                }
                this.setData(patch);
            },
        });
    },
});
