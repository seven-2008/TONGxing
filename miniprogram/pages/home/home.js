/**
 * 首页总览（辅助功能，对应设计文档六）
 * 聚合统计卡、六步闭环、快捷入口、已确定的方案；纯本地状态为主。
 *
 * v2.6：新增「当前位置天气概览」——复用 weather-api 的定位链路，
 *   进入首页自动定位 → 反向地理编码 → 拉实时天气，展示今日天气摘要；
 *   权限被拒行内提示并可去设置，定位/网络失败回退本机缓存或内置示例，
 *   并如实标注来源（实时/缓存/示例），不冒充实时。
 *   与城市页共用 weatherCache，不新增数据结构。
 *
 * 依赖：local-store（状态与天气缓存）、weather-api（定位与天气）。
 */
var store = require('../../utils/local-store');
var weatherApi = require('../../utils/weather-api');

Page({
    data: {
        profile: null,
        stats: { candidates: 0, inspirations: 0, scenarios: 0, archives: 0, expenses: 0 },
        loopSteps: [
            { name: '主动分享', desc: '灵感归集 · 图片/文本' },
            { name: '要素抽取', desc: '带来源与置信度' },
            { name: '城市分析', desc: '天气/报价/时间/路况' },
            { name: '行程生成', desc: '硬约束 + 加权评分' },
            { name: '变化应对', desc: '红字警告 + 备选' },
            { name: '确认归档', desc: '一键确定 + 回看' },
        ],
        finalPlan: null,
        privacy: '本地为主 · 协同可选',

        // ---- 定位天气概览（默认未开启，等待自动定位结果） ----
        locating: false,               // 正在定位/拉取中
        locationLabel: '',             // 当前位置描述（城市或经纬度）
        weatherLive: false,            // 当前展示是否为实时天气
        weatherBadge: '示例',          // 徽章：实时 / 缓存 / 示例
        weatherSource: '',             // 来源说明
        weatherToday: null,            // 今日天气摘要 {icon,label,temp,tip}
        geoError: '',                  // 错误提示（权限被拒时可引导去设置）
    },

    onLoad: function () {
        this.autoLocate();   // 进入首页即请求定位，展示当前位置天气
    },

    onShow: function () {
        this.load();
        // 本次会话尚无实时天气时，先用本机缓存填充，避免空白
        if (!this.data.weatherLive) this.loadWeatherFromCache();
    },

    /** 加载原有聚合数据（未改动业务逻辑） */
    load: function () {
        var st = store.getState();
        var fp = null;
        (st.candidates || []).forEach(function (c) {
            if (c.id === st.finalPlanId) fp = c;
        });
        this.setData({
            profile: st.profile,
            stats: {
                candidates: (st.candidates || []).length,
                inspirations: (st.inspirations || []).length,
                scenarios: (st.scenarios || []).length,
                archives: (st.archives || []).length,
                expenses: (st.expenses || []).length,
            },
            finalPlan: fp,
        });
    },

    /* ==================== 定位天气概览 ==================== */

    /**
     * 自动定位 → 反向地理编码 → 拉实时天气 → 写缓存 → 展示。
     * 任一步失败回退，由 handleGeoError 分类处理。
     */
    autoLocate: function () {
        var self = this;
        this.setData({ locating: true, geoError: '' });
        weatherApi.getLocation().then(function (loc) {
            return weatherApi.reverseGeocode(loc.lat, loc.lon).then(function (geo) {
                var city = geo.city || '';
                return weatherApi.fetchWeather(loc.lat, loc.lon).then(function (w) {
                    // 写入与城市页共用的 weatherCache，断网时首页也能回退
                    var st = store.getState();
                    var cache = Object.assign({}, st.weatherCache || {});
                    cache[city || '当前位置'] = { fetchedAt: w.fetchedAt, data: w.data, source: w.source };
                    store.save({ weatherCache: cache });
                    self.applyWeather(w, geo.label || city || '当前位置', w.source, true);
                    self.setData({ locating: false });
                });
            });
        }).catch(function (err) {
            self.setData({ locating: false });
            // 先尝试用缓存兜底，再提示来源
            if (!self.data.weatherLive) self.loadWeatherFromCache();
            self.handleGeoError(err);
        });
    },

    /**
     * 从本机 weatherCache 取 fetchedAt 最新的一条天气，填入概览。
     * 缓存一律标为「缓存」，不冒充实时。
     */
    loadWeatherFromCache: function () {
        var st = store.getState();
        var cache = st.weatherCache || {};
        var best = null, bestCity = '';
        Object.keys(cache).forEach(function (city) {
            var v = cache[city];
            if (!v || !v.data) return;
            if (!best || (v.fetchedAt || 0) > (best.fetchedAt || 0)) {
                best = v; bestCity = city;
            }
        });
        if (!best) return;
        this.applyWeather(
            { data: best.data },
            bestCity,
            (best.source || '本机天气缓存') + '（缓存）',
            false
        );
    },

    /** 把天气结果转为首页概览展示字段 */
    applyWeather: function (w, label, source, live) {
        var days = Object.keys(w.data || {}).sort();
        var today = days.length ? w.data[days[0]] : null;
        this.setData({
            locationLabel: label,
            weatherToday: today,
            weatherSource: source,
            weatherLive: !!live,
            weatherBadge: live ? '实时' : '缓存',
        });
    },

    /**
     * 失败处理：权限被拒行内提示（可去设置）；其他失败仅标注来源回退。
     * 首页不自动弹窗，避免每次进入打扰用户。
     */
    handleGeoError: function (err) {
        err = err || {};
        if (err.code === 'DENIED') {
            this.setData({
                locationLabel: this.data.locationLabel || '未开启定位',
                weatherBadge: this.data.weatherToday ? this.data.weatherBadge : '示例',
                geoError: '定位权限被拒绝，显示缓存/示例天气',
            });
        } else {
            this.setData({
                geoError: (err.message || '定位或天气获取失败') + '，显示缓存/示例天气',
            });
        }
    },

    /** 点击卡片：手动重新定位 */
    relocate: function () { this.autoLocate(); },

    /** 权限被拒后去设置页授权，成功则重新定位 */
    goLocationSetting: function () {
        var self = this;
        weatherApi.openLocationSetting().then(function (ok) {
            if (ok) self.autoLocate();
        });
    },

    go: function (e) { wx.navigateTo({ url: e.currentTarget.dataset.url }); },
    goTab: function (e) { wx.switchTab({ url: e.currentTarget.dataset.url }); },
});
