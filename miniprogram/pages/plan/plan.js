/**
 * 方案页（核心功能 P0）—— 可行旅游方案生成 + 方案对比与用户确认
 * ============================================================
 * 链路（设计文档四 + 二（二）核心 P0）：
 *   要素确认 → 硬约束过滤 → 加权评分 → 候选方案(≤3) → 查看依据/修正 → 投票 → 一键确定归档
 *
 * 数据来源：extract.js 抽取的字段（用户已可修正）+ city-profiles.js 城市画像 + plan-engine.js 引擎。
 * 全部本地计算，不联网；报价为参考价，界面逐项标注。
 */
var store = require('../../utils/local-store');
var extract = require('../../utils/extract');
var cityProfiles = require('../../utils/city-profiles');
var engine = require('../../utils/plan-engine');

Page({
    data: {
        fields: [],          // 可修正的抽取字段
        cityList: [],
        cityIndex: -1,
        result: null,        // 引擎输出 { candidates, weights, ... }
        selectedId: '',      // 展开查看依据的候选
        voteMsg: '',
        confirmMsg: '',
        generating: false,
    },

    onShow: function () { this.loadFields(); },

    /** 从本地状态读取抽取字段；为空时给出空白字段供手动填写 */
    loadFields: function () {
        var st = store.getState();
        var fields = (st.extracted && st.extracted.length) ? st.extracted : extract.extractAll(st.inspirations || []);
        if (!fields.length) fields = extract.extractAll([]); // 返回 7 个空字段
        this.setData({ fields: fields, cityList: cityProfiles.listCities() });
        this.syncCityIndex(fields);
    },

    syncCityIndex: function (fields) {
        var self = this;
        var dest = '';
        (fields || []).forEach(function (f) { if (f.key === '地点') dest = f.value; });
        // 抽取字段没有地点时，用登录时保存的"常驻城市"作为默认值（替代自动定位）
        var st = store.getState();
        var fallback = (st.settings && st.settings.defaultCity) || '';
        var use = dest || fallback;
        var idx = this.data.cityList.indexOf(cityProfiles.normalizeCity(use));
        if (!dest && idx >= 0 && use) {
            // 把默认城市写回"地点"字段，用户可直接生成或再修正
            fields = (fields || []).map(function (f) {
                if (f.key === '地点' && !f.value) {
                    return { key: f.key, value: self.data.cityList[idx], conf: 1, source: '常驻城市(登录设置)', editable: true };
                }
                return f;
            });
            self.setData({ fields: fields });
        }
        this.setData({ cityIndex: idx });
    },

    /** 用户修正字段值 */
    onFieldInput: function (e) {
        var key = e.currentTarget.dataset.key;
        var val = e.detail.value;
        var fields = this.data.fields.map(function (f) {
            if (f.key === key) { f.value = val; f.conf = 1; f.source = '用户手动修正'; }
            return f;
        });
        this.setData({ fields: fields });
    },

    pickCity: function (e) {
        var idx = Number(e.detail.value);
        var city = this.data.cityList[idx];
        var fields = this.data.fields.map(function (f) {
            if (f.key === '地点') { f.value = city; f.conf = 1; f.source = '用户选择'; }
            return f;
        });
        this.setData({ fields: fields, cityIndex: idx });
    },

    /** 生成候选方案 */
    generate: function () {
        if (this.data.generating) return;
        var self = this;
        this.setData({ generating: true, result: null, confirmMsg: '', voteMsg: '' });
        // 用 setTimeout 让 loading 先渲染
        setTimeout(function () {
            try {
                var st = store.getState();
                var ctx = extract.toConstraints(self.data.fields);
                var profile = cityProfiles.buildProfile(ctx.destination, st.weatherCache && st.weatherCache[ctx.destination] ? st.weatherCache[ctx.destination].data : {}, {
                    timeWindows: st.members && st.members.length ? st.members[0].windows : {},
                    roadRisks: st.scenarios || [],
                });
                ctx.cityProfile = profile;
                ctx.weatherLevel = profile.outdoorSuitability.level;
                ctx.weatherText = profile.outdoorSuitability.text;
                ctx.roadRisks = st.scenarios || [];
                var result = engine.generateCandidates(ctx);
                // 保存抽取字段与候选到本地
                store.save({ extracted: self.data.fields, candidates: result.candidates });
                self.setData({ result: result, generating: false });
            } catch (err) {
                self.setData({ generating: false, confirmMsg: '生成失败：' + ((err && err.message) || '请重试') });
            }
        }, 60);
    },

    /** 展开/收起评分依据 */
    toggleDetail: function (e) {
        var id = e.currentTarget.dataset.id;
        this.setData({ selectedId: this.data.selectedId === id ? '' : id });
    },

    /** 修正候选的预算估算（写回生成记录，重新评分） */
    reviseEstimate: function (e) {
        var id = e.currentTarget.dataset.id;
        var self = this;
        wx.showModal({
            title: '修正预算估算',
            editable: true,
            placeholderText: '输入数字',
            content: '',
            success: function (res) {
                if (!res.confirm) return;
                var n = Number((res.content || '').trim());
                if (!n || n <= 0) { self.setData({ voteMsg: '请输入有效数字' }); return; }
                var st = store.getState();
                var ctx = extract.toConstraints(self.data.fields);
                var list = (self.data.result ? self.data.result.candidates : st.candidates || []).map(function (c) {
                    if (c.id === id) return engine.reviseCandidate(c, { estimate: n }, ctx);
                    return c;
                });
                store.save({ candidates: list });
                self.refreshResultList(list);
                self.setData({ voteMsg: '已修正并重新评分' });
            },
        });
    },

    refreshResultList: function (list) {
        var r = this.data.result || {};
        r.candidates = list;
        this.setData({ result: r });
    },

    /** 恢复原始抽取结果 */
    resetFields: function () {
        var st = store.getState();
        var fresh = extract.extractAll(st.inspirations || []);
        this.setData({ fields: fresh, result: null });
        this.syncCityIndex(fresh);
        store.save({ extracted: fresh });
    },

    /** 投票 */
    vote: function (e) {
        var id = e.currentTarget.dataset.id;
        var st = store.getState();
        st.votes = st.votes || {};
        st.votes[id] = (st.votes[id] || 0) + 1;
        store.save({ votes: st.votes });
        this.setData({ voteMsg: '已投票（本机记录，演示用）' });
    },

    /** 一键确定最终方案 → 同步时间轴 → 归档 */
    confirmFinal: function (e) {
        var id = e.currentTarget.dataset.id;
        var st = store.getState();
        var list = st.candidates || [];
        var chosen = list.find(function (c) { return c.id === id; });
        if (!chosen) return;
        var self = this;
        wx.showModal({
            title: '确定最终方案',
            content: '确定后将生成行程时间轴并归档到历史计划，继续吗？',
            success: function (res) {
                if (!res.confirm) return;
                // 生成时间轴
                var timeline = [];
                (chosen.days || []).forEach(function (d) {
                    (d.items || []).forEach(function (it) {
                        timeline.push({
                            day: d.label, date: d.date, time: it.time, title: it.title,
                            place: '', affected: !!it.affected, backup: it.buffer || '',
                            period: it.period || '', status: '已确定',
                        });
                    });
                });
                // 归档
                var archive = {
                    id: 'arc-' + Date.now(),
                    trip: (chosen.destination || '旅行') + ' · ' + (chosen.dates || ''),
                    finalPlan: chosen, timeline: timeline,
                    votes: st.votes || {}, createdAt: new Date().toISOString(),
                };
                var archives = (st.archives || []).slice();
                archives.unshift(archive);
                store.save({ finalPlanId: id, timeline: timeline, archives: archives });
                self.setData({ confirmMsg: '已确定最终方案：' + chosen.name });
                wx.showToast({ title: '已确定并归档', icon: 'success' });
            },
        });
    },

    goTimeline: function () {
        wx.navigateTo({ url: '/pages/timeline/timeline' });
    },
});
