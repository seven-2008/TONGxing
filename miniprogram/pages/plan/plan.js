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
var tripApi = require('../../utils/trip-api');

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

        // 云端协同（L2）：本地仅存行程索引，真实数据在 tx_trips
        cloudTrip: null,     // {id, code, title, isOwner, joinedAt}
        cloudView: null,     // 云端行程视图 {members, votes, myVote, candidates...}
        cloudCodeInput: '',  // 行程码输入
        cloudMsg: '',        // 协同操作提示
        cloudBusy: false,    // 防重复提交
    },

    onLoad: function () {
        // 恢复本机已加入的协同行程索引
        var ct = store.getState().cloudTrip || null;
        this.setData({ cloudTrip: ct });
    },

    onShow: function () {
        this.loadFields();
        // 已加入行程：每次进页面静默拉取云端最新数据
        if (this.data.cloudTrip && this.data.cloudTrip.id) this.refreshCloud(true);
    },

    /* ==================== 云端协同（一起规划） ==================== */

    /**
     * 把云端票数合并进候选数组，供 WXML 直接显示（WXML 不支持动态键 votes[id]）。
     * 只改展示字段 _voteCount / _mine，不落盘、不影响本地评分。
     */
    applyVoteBadges: function (candidates, view) {
        var list = candidates || [];
        var votes = (view && view.votes) || {};
        var myVote = (view && view.myVote) || '';
        return list.map(function (c) {
            return Object.assign({}, c, {
                _voteCount: votes[c.id] || 0,
                _mine: myVote === c.id,
            });
        });
    },

    /** 行程码输入 */
    onCloudCodeInput: function (e) {
        this.setData({ cloudCodeInput: e.detail.value, cloudMsg: '' });
    },

    /** 创建协同行程：把当前本地候选方案上传云端 */
    createCloud: function () {
        var that = this;
        if (that.data.cloudBusy) return;
        if (!tripApi.available()) { that.setData({ cloudMsg: '当前微信版本不支持云开发' }); return; }
        var st = store.getState();
        that.setData({ cloudBusy: true, cloudMsg: '正在创建协同行程…' });
        tripApi.create(
            (st.profile && st.profile.name ? st.profile.name : '旅行者') + ' 的行程',
            st.extracted || [],
            st.candidates || []
        ).then(function (res) {
            var v = res.data || {};
            var ct = { id: v.id, code: v.code, title: v.title, isOwner: true, joinedAt: new Date().toISOString() };
            store.save({ cloudTrip: ct });
            that.setData({ cloudBusy: false, cloudTrip: ct, cloudView: v, cloudMsg: '已创建，把行程码发给好友即可一起规划' });
        }).catch(function (e) {
            that.setData({ cloudBusy: false, cloudMsg: e.message });
        });
    },

    /** 凭行程码加入协同行程 */
    joinCloud: function () {
        var that = this;
        if (that.data.cloudBusy) return;
        var code = String(that.data.cloudCodeInput || '').trim().toUpperCase();
        if (!code) { that.setData({ cloudMsg: '请输入 6 位行程码' }); return; }
        if (!tripApi.available()) { that.setData({ cloudMsg: '当前微信版本不支持云开发' }); return; }
        that.setData({ cloudBusy: true, cloudMsg: '正在加入…' });
        tripApi.join(code).then(function (res) {
            var v = res.data || {};
            var ct = { id: v.id, code: v.code, title: v.title, isOwner: !!v.isOwner, joinedAt: new Date().toISOString() };
            store.save({ cloudTrip: ct });
            that.setData({
                cloudBusy: false, cloudTrip: ct, cloudView: v, cloudCodeInput: '',
                cloudMsg: '已加入「' + (v.title || '共享行程') + '」，候选方案已同步到本机',
            });
            // 云端候选方案覆盖本机，保证两边看到同一份
            if (Array.isArray(v.candidates)) {
                store.save({ candidates: v.candidates, fields: v.fields || [] });
                that.setData({ result: null });
                that.loadFields();
            }
        }).catch(function (e) {
            that.setData({ cloudBusy: false, cloudMsg: e.message });
        });
    },

    /** 拉取云端最新数据（silent=true 时不提示） */
    refreshCloud: function (silent) {
        var that = this;
        var ct = that.data.cloudTrip;
        if (!ct || !ct.id || !tripApi.available()) return;
        if (!silent) that.setData({ cloudMsg: '正在同步…' });
        tripApi.get(ct.id).then(function (res) {
            var v = res.data || {};
            that.setData({
                cloudView: v,
                cloudMsg: silent ? '' : '已同步云端最新数据',
                // 合并票数到展示数组
                result: that.data.result ? Object.assign({}, that.data.result, {
                    candidates: that.applyVoteBadges(that.data.result.candidates, v),
                }) : null,
            });
            // 票数以云端为准，覆盖本机演示计数
            if (v.votes && typeof v.votes === 'object') store.save({ votes: v.votes });
        }).catch(function (e) {
            if (!silent) that.setData({ cloudMsg: e.message });
        });
    },

    /** 复制行程码发给好友 */
    copyCloudCode: function () {
        var code = this.data.cloudTrip && this.data.cloudTrip.code;
        if (!code) return;
        wx.setClipboardData({
            data: '我的同行行程码：' + code + '（打开小程序 → 方案 → 输入行程码加入，一起规划）',
            success: function () { wx.showToast({ title: '行程码已复制', icon: 'success' }); },
        });
    },

    /** 把本地最新候选方案同步到云端 */
    syncCloudCandidates: function () {
        var that = this;
        var ct = that.data.cloudTrip;
        if (!ct || !ct.id || that.data.cloudBusy) return;
        var st = store.getState();
        that.setData({ cloudBusy: true, cloudMsg: '正在同步候选方案…' });
        tripApi.syncCandidates(ct.id, st.extracted || [], st.candidates || []).then(function () {
            that.setData({ cloudBusy: false, cloudMsg: '候选方案已同步给所有成员' });
            that.refreshCloud(true);
        }).catch(function (e) {
            that.setData({ cloudBusy: false, cloudMsg: e.message });
        });
    },

    /** 退出协同行程 */
    leaveCloud: function () {
        var that = this;
        var ct = that.data.cloudTrip;
        if (!ct || !ct.id || that.data.cloudBusy) return;
        wx.showModal({
            title: '退出协同行程',
            content: '退出后不再共享该行程的候选方案与投票，本机数据保留。确定退出？',
            success: function (r) {
                if (!r.confirm) return;
                that.setData({ cloudBusy: true });
                tripApi.leave(ct.id).then(function () {
                    store.save({ cloudTrip: null });
                    that.setData({ cloudBusy: false, cloudTrip: null, cloudView: null, cloudMsg: '已退出协同行程' });
                }).catch(function (e) {
                    that.setData({ cloudBusy: false, cloudMsg: e.message });
                });
            },
        });
    },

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

                // 已加入协同行程：生成后自动把候选同步给所有成员
                var ct = self.data.cloudTrip;
                if (ct && ct.id) {
                    tripApi.syncCandidates(ct.id, self.data.fields, result.candidates).then(function () {
                        self.setData({ cloudMsg: '候选方案已同步给同行成员' });
                        self.refreshCloud(true);
                    }).catch(function (e) {
                        self.setData({ cloudMsg: '候选同步失败：' + e.message });
                    });
                }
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

    /** 投票：已加入协同行程走云端一人一票；否则本机演示计数 */
    vote: function (e) {
        var that = this;
        var id = e.currentTarget.dataset.id;
        var ct = that.data.cloudTrip;

        // 本地模式（未加入行程）：保持原有演示行为
        if (!ct || !ct.id) {
            var st = store.getState();
            st.votes = st.votes || {};
            st.votes[id] = (st.votes[id] || 0) + 1;
            store.save({ votes: st.votes });
            that.setData({ voteMsg: '已投票（本机记录，演示用）' });
            return;
        }

        // 云端模式：一人一票，重复投同一方案视为改投/幂等
        if (that.data.cloudBusy) return;
        that.setData({ cloudBusy: true, voteMsg: '正在提交投票…' });
        tripApi.vote(ct.id, id).then(function (res) {
            var d = res.data || {};
            store.save({ votes: d.votes || {} });
            that.setData({ cloudBusy: false, voteMsg: '已投票（云端同步，同行成员可见）' });
            that.refreshCloud(true);
        }).catch(function (err) {
            that.setData({ cloudBusy: false, voteMsg: err.message });
        });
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

                // 已加入协同行程：把最终方案同步给所有成员（仅创建者可成功）
                var ct = self.data.cloudTrip;
                if (ct && ct.id) {
                    if (!ct.isOwner) {
                        self.setData({ confirmMsg: '已在本机确定；仅创建者能同步给所有成员' });
                        return;
                    }
                    tripApi.confirm(ct.id, id, timeline).then(function () {
                        self.setData({ confirmMsg: '已确定并同步给所有成员：' + chosen.name });
                        self.refreshCloud(true);
                    }).catch(function (e) {
                        self.setData({ confirmMsg: '本机已确定，但云端同步失败：' + e.message });
                    });
                }
                wx.showToast({ title: '已确定并归档', icon: 'success' });
            },
        });
    },

    goTimeline: function () {
        wx.navigateTo({ url: '/pages/timeline/timeline' });
    },
});
