const { DATA_HZ, DATA_CD } = require('../../utils/demo-data');

const DEMO = { hz: DATA_HZ, cd: DATA_CD };
const STORE_KEY = 'tongxing-miniprogram-insp-v1';

// 本机补充的灵感（与网页版 localStorage 行为一致）
function readCustom() {
    try {
        const raw = wx.getStorageSync(STORE_KEY);
        return raw && typeof raw === 'object' ? raw : { hz: [], cd: [] };
    } catch (e) {
        return { hz: [], cd: [] };
    }
}

function saveCustom(v) {
    try {
        wx.setStorageSync(STORE_KEY, v);
    } catch (e) { /* 忽略 */ }
}

Page({
    data: {
        tripId: 'hz',
        trip: null,
        items: [],        // demo + 本机新增
        customCount: 0,
        draft: '',
        parsing: false,
        msg: '',
    },

    onLoad() {
        this.apply(this.data.tripId);
    },

    apply(tripId) {
        const t = DEMO[tripId] || DATA_HZ;
        const custom = readCustom()[tripId] || [];
        const items = t.inspirations.concat(custom);
        this.setData({
            tripId,
            trip: t,
            items,
            customCount: custom.length,
            msg: '',
        });
    },

    switchTrip(e) {
        this.apply(e.currentTarget.dataset.id);
    },

    onDraft(e) {
        this.setData({ draft: e.detail.value, msg: '' });
    },

    // 预制演示解析：把草稿作为一条「聊天分享」灵感收录（与网页版演示口径一致）
    parseDraft() {
        const text = (this.data.draft || '').trim();
        if (!text) {
            this.setData({ msg: '请先输入要分享的内容' });
            return;
        }
        if (this.data.parsing) return;
        this.setData({ parsing: true });
        setTimeout(() => {
            const custom = readCustom();
            const id = `${this.data.tripId}-c${Date.now()}`;
            custom[this.data.tripId] = custom[this.data.tripId] || [];
            custom[this.data.tripId].push({
                id,
                type: 'chat',
                typeName: '聊天分享',
                text: `「${text}」`,
                from: '我 · 手动分享',
                time: this.now(),
                status: '已解析',
                source: '用户主动分享',
            });
            saveCustom(custom);
            this.apply(this.data.tripId);
            this.setData({ parsing: false, draft: '', msg: '已收录并解析（预制演示）' });
        }, 600);
    },

    removeCustom(e) {
        const { id } = e.currentTarget.dataset;
        const custom = readCustom();
        custom[this.data.tripId] = (custom[this.data.tripId] || []).filter((x) => x.id !== id);
        saveCustom(custom);
        this.apply(this.data.tripId);
    },

    now() {
        const d = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    },

    goAi() {
        wx.navigateTo({ url: '/pages/ai/ai' });
    },
});
