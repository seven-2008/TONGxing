const { DATA_HZ, DATA_CD, ALL_TRIPS } = require('../../utils/demo-data');
const { plans } = require('../../utils/plan-store');

const DEMO = { hz: DATA_HZ, cd: DATA_CD };

Page({
    data: {
        authState: 'checking',
        tripId: 'hz',
        trip: null,
        trips: ALL_TRIPS,
        todayCount: 0,
        todayDone: 0,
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
            this.setData({ authState: 'signed-in' });
            this.applyTrip(this.data.tripId);
            await this.loadToday();
        } catch (e) {
            wx.switchTab({ url: '/pages/index/index' });
        }
    },

    applyTrip(id) {
        const t = DEMO[id] || DATA_HZ;
        const days = t.days.map((d) => ({
            ...d,
            count: d.items.length,
            weatherIcon: d.weather,
        }));
        this.setData({ tripId: id, trip: { ...t, days } });
    },

    switchTrip(e) {
        this.applyTrip(e.currentTarget.dataset.id);
    },

    async loadToday() {
        const today = this.fmtToday();
        const { data, error } = await plans.list();
        if (error) return;
        const todays = (data || []).filter((p) => p.planDate === today);
        this.setData({
            todayCount: todays.length,
            todayDone: todays.filter((p) => p.done).length,
        });
    },

    fmtToday() {
        const d = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    },

    go(e) {
        const url = e.currentTarget.dataset.url;
        if (url === '/pages/index/index') {
            wx.switchTab({ url });
        } else {
            wx.navigateTo({ url });
        }
    },
});
