/**
 * 城市分析页（次要功能 P1）
 * ============================================================
 * 对应设计文档第五章：城市环境画像 / 天气分析 / 车票与报价分析 /
 *   出行时间分析 / 路况风险分析 / 跨城市对比。
 *
 * 城市画像由 city-profiles.buildProfile 构造；天气来自本地缓存或内置示例，
 * 断网/无数据时明确标注「缓存/示例」，不冒充实时。报价为参考价。
 */
var store = require('../../utils/local-store');
var cityProfiles = require('../../utils/city-profiles');

Page({
    data: {
        cityList: [],
        cityIndex: 0,
        profile: null,
        tab: 'weather',      // weather | price | time | road | compare
        compareRows: [],
        // 天气示例注入（离线可演示，界面标注来源）
        demoWeather: {
            'Day 1': { icon: '☀', label: '晴', temp: '8~15°C', rain: 0.1, tip: '适合湖边步行', source: '内置示例·非实时' },
            'Day 2': { icon: '☂', label: '小雨', temp: '6~11°C', rain: 0.8, tip: '降雨概率 80%，户外建议调整', source: '内置示例·非实时' },
            'Day 3': { icon: '☁', label: '多云', temp: '7~13°C', rain: 0.2, tip: '体感舒适，适合展馆', source: '内置示例·非实时' },
        },
    },

    onLoad: function () {
        var list = cityProfiles.listCities();
        this.setData({ cityList: list });
        this.build(list[0]);
    },

    pickCity: function (e) {
        var idx = Number(e.detail.value);
        this.setData({ cityIndex: idx });
        this.build(this.data.cityList[idx]);
    },

    build: function (city) {
        var st = store.getState();
        var cached = st.weatherCache && st.weatherCache[city];
        var weather = cached ? cached.data : this.data.demoWeather;
        var profile = cityProfiles.buildProfile(city, weather, {
            timeWindows: (st.members || []).reduce(function (acc, m) {
                if (m.windows) acc[m.name] = m.windows;
                return acc;
            }, {}),
            roadRisks: st.scenarios || [],
        });
        this.setData({ profile: profile });
        this.buildCompare();
    },

    /** 跨城市对比：为 3 个代表性城市构造画像后组织成表 */
    buildCompare: function () {
        var names = ['杭州', '成都', '厦门'];
        var profiles = names.map(function (n) {
            return cityProfiles.buildProfile(n, {}, { roadRisks: [] });
        });
        this.setData({ compareRows: cityProfiles.compareCities(profiles) });
    },

    setTab: function (e) { this.setData({ tab: e.currentTarget.dataset.tab }); },

    /** 把参考报价转为订单条目（本地，状态由用户管理） */
    quoteToOrder: function (e) {
        var idx = Number(e.currentTarget.dataset.idx);
        var q = this.data.profile.quotes[idx];
        var st = store.getState();
        var orders = (st.orders || []).slice();
        orders.unshift({
            id: 'ord-' + Date.now(), title: q.name, amount: q.cny,
            status: '待确认', source: q.source,
        });
        store.save({ orders: orders });
        wx.showToast({ title: '已转为订单（参考价）', icon: 'success' });
    },
});
