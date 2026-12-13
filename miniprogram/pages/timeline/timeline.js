/**
 * 行程时间轴页（核心功能 P0）—— 变化应对与行程同步
 * ============================================================
 * 对应设计文档二（二）核心 P0 + 六（辅助）变化应对：
 *   - 记录天气/延误/取消/路况等变化，填写影响与备选动作。
 *   - 已确定的变化同步到时间轴对应时间，显示红字警告。
 *   - 新增路况风险会回流到城市画像与方案评分（st.scenarios）。
 * 全部本地；敏感操作（改签/通知/日历）标注由用户本人完成。
 */
var store = require('../../utils/local-store');

var SCENARIO_TYPES = ['天气', '延误', '取消', '封路', '严重拥堵', '夜间山路'];

Page({
    data: {
        timeline: [],
        groups: [],          // 按 day 分组
        scenarios: [],
        types: SCENARIO_TYPES,
        typeIndex: 0,
        formImpact: '',
        formBackup: '',
        formDay: '',
        formTime: '',
        msg: '',
        showForm: false,
    },

    onShow: function () { this.load(); },

    load: function () {
        var st = store.getState();
        var timeline = st.timeline || [];
        var map = {};
        timeline.forEach(function (t) {
            var key = t.day || '未分组';
            (map[key] = map[key] || []).push(t);
        });
        var groups = Object.keys(map).map(function (k) {
            return { day: k, items: map[k], affected: map[k].filter(function (x) { return x.affected; }).length };
        });
        this.setData({
            timeline: timeline, groups: groups,
            scenarios: st.scenarios || [], msg: '',
        });
    },

    toggleForm: function () { this.setData({ showForm: !this.data.showForm }); },

    pickType: function (e) { this.setData({ typeIndex: Number(e.detail.value) }); },
    onImpact: function (e) { this.setData({ formImpact: e.detail.value }); },
    onBackup: function (e) { this.setData({ formBackup: e.detail.value }); },
    onDay: function (e) { this.setData({ formDay: e.detail.value }); },
    onTime: function (e) { this.setData({ formTime: e.detail.value }); },

    /** 新增变化应对记录；「已确定」的真实变化会同步到时间轴红字警告 */
    addScenario: function () {
        var d = this.data;
        if (!d.formImpact.trim()) { this.setData({ msg: '请填写影响说明' }); return; }
        var st = store.getState();
        var type = d.types[d.typeIndex];
        var scenario = {
            id: 'sc-' + Date.now(),
            type: type,
            title: type + '变化',
            impact: d.formImpact.trim(),
            backup: d.formBackup.trim(),
            day: d.formDay.trim(),
            time: d.formTime.trim(),
            status: '已确定',
        };
        var scenarios = (st.scenarios || []).slice();
        scenarios.unshift(scenario);

        // 同步到时间轴：按 day+time 命中则标记 affected 并写入备选；否则追加一条
        var timeline = (st.timeline || []).slice();
        var matched = false;
        timeline.forEach(function (t) {
            if (d.formDay && d.formTime && t.day === d.formDay && t.time === d.formTime) {
                t.affected = true;
                t.backup = scenario.backup || t.backup;
                t.warn = scenario.impact;
                matched = true;
            }
        });
        if (!matched && d.formDay) {
            timeline.push({
                day: d.formDay, date: '', time: d.formTime || '--:--',
                title: type + '（变化提醒）', place: '', affected: true,
                backup: scenario.backup, warn: scenario.impact, status: '变化同步',
            });
        }
        store.save({ scenarios: scenarios, timeline: timeline });
        this.setData({
            scenarios: scenarios, formImpact: '', formBackup: '', formDay: '', formTime: '',
            showForm: false, msg: '已记录变化并同步到时间轴（红字警告）',
        });
        this.load();
    },

    /** 标记变化为处理完成（清除时间轴红字） */
    resolve: function (e) {
        var id = e.currentTarget.dataset.id;
        var st = store.getState();
        var scenarios = (st.scenarios || []).map(function (s) {
            if (s.id === id) { s.status = '已处理'; return s; }
            return s;
        });
        store.save({ scenarios: scenarios });
        this.setData({ msg: '已标记处理完成' });
        this.load();
    },

    /** 删除变化记录 */
    remove: function (e) {
        var id = e.currentTarget.dataset.id;
        var self = this;
        wx.showModal({
            title: '删除变化记录', content: '确定删除这条变化记录吗？',
            success: function (res) {
                if (!res.confirm) return;
                var st = store.getState();
                var scenarios = (st.scenarios || []).filter(function (s) { return s.id !== id; });
                store.save({ scenarios: scenarios });
                self.setData({ msg: '已删除' });
                self.load();
            },
        });
    },
});
