const { DATA_HZ, DATA_CD } = require('../../utils/demo-data');

const DEMO = { hz: DATA_HZ, cd: DATA_CD };

Page({
    data: {
        tripId: 'hz',
        trip: null,
        step: 1,            // 1 理解 / 2 生成 / 3 提醒 / 4 确认
        dayIdx: 0,
        selectedAlt: {},    // alertId -> optionId
        alertDone: {},      // alertId -> true（已确认替换）
        feedback: '',
        feedbackMsg: '',
    },

    onLoad() {
        this.apply(this.data.tripId);
    },

    apply(tripId) {
        const t = DEMO[tripId] || DATA_HZ;
        const days = t.days.map((d) => ({
            ...d,
            items: d.items.map((it) => ({ ...it, affectedCls: it.affected ? 'affected' : '' })),
        }));
        // 默认选中每个提醒的推荐方案
        const selectedAlt = {};
        (t.alerts || []).forEach((a) => {
            const rec = (a.alternatives || []).find((o) => o.recommended);
            if (rec) selectedAlt[a.id] = rec.id;
        });
        this.setData({
            tripId,
            trip: { ...t, days },
            dayIdx: 0,
            selectedAlt,
            alertDone: {},
            feedback: '',
            feedbackMsg: '',
        });
    },

    switchTrip(e) {
        this.apply(e.currentTarget.dataset.id);
    },

    setStep(e) {
        this.setData({ step: Number(e.currentTarget.dataset.step) });
    },

    prevStep() {
        if (this.data.step > 1) this.setData({ step: this.data.step - 1 });
    },

    nextStep() {
        if (this.data.step < 4) this.setData({ step: this.data.step + 1 });
    },

    setDay(e) {
        this.setData({ dayIdx: Number(e.currentTarget.dataset.idx) });
    },

    pickAlt(e) {
        const { alert, opt } = e.currentTarget.dataset;
        this.setData({ [`selectedAlt.${alert}`]: opt });
    },

    confirmAlt(e) {
        const { alert } = e.currentTarget.dataset;
        if (!this.data.selectedAlt[alert]) {
            wx.showToast({ title: '请先选择一个方案', icon: 'none' });
            return;
        }
        this.setData({ [`alertDone.${alert}`]: true });
        wx.showToast({ title: '已确认替换', icon: 'success' });
    },

    onFeedback(e) {
        this.setData({ feedback: e.detail.value, feedbackMsg: '' });
    },

    submitFeedback() {
        const t = (this.data.feedback || '').trim();
        if (!t) {
            this.setData({ feedbackMsg: '请先填写反馈内容' });
            return;
        }
        this.setData({ feedbackMsg: '反馈已记录，将回流优化下一版方案（演示）', feedback: '' });
    },
});
