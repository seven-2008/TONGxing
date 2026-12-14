/**
 * 城市分析页（次要功能 P1）
 * ============================================================
 * 对应设计文档第五章：城市环境画像 / 天气分析 / 车票与报价分析 /
 *   出行时间分析 / 路况风险分析 / 跨城市对比。
 *
 * 天气来源（按优先级）：实时定位天气 > 本机缓存 > 内置示例。
 *   - onLoad 自动定位 → 反向地理编码 → 拉实时天气并展示；
 *   - onShow 若本次会话无实时结果，用 weatherCache 最新一条兜底；
 *   - 拒绝授权 / 定位失败 / 网络失败时，自动回退到缓存或内置示例，
 *     并以「实时 / 缓存 / 示例」三态徽章如实标注来源，不冒充实时；
 *   - 报价为内置参考价，非实时成交价。
 *
 * 定位链路已与首页对齐四点：
 *   1) 进页面缓存兜底（onShow）；2) 缓存取 fetchedAt 最新一条；
 *   3) 三态徽章；4) 权限拒绝行内提示 +「去设置」入口，不弹窗。
 * 城市页独有能力全部保留：五 tab 画像 / 实况补充 / 跨城对比 /
 *   城市切换 / 报价转订单 / 手动重新定位。
 *
 * 依赖：local-store（状态与缓存）、city-profiles（画像与内置坐标）、weather-api（定位与天气）。
 */
var store = require('../../utils/local-store');
var cityProfiles = require('../../utils/city-profiles');
var weatherApi = require('../../utils/weather-api');

Page({
    data: {
        cityList: [],
        cityIndex: 0,
        profile: null,
        tab: 'weather',      // weather | price | time | road | compare
        compareRows: [],

        // 定位状态
        locating: false,               // 正在定位/拉取中
        locationLabel: '未开启定位',   // 当前位置描述（城市或经纬度）
        locationSource: '',            // 位置来源：实时定位 / 内置坐标匹配 / 本机天气缓存（离线兜底）
        geoError: '',                  // 行内错误提示
        geoDenied: false,              // 是否权限被拒（决定「去设置」入口是否显示）
        weatherLive: false,            // 当前展示的是否为实时天气
        weatherBadge: '示例',          // 徽章：实时 / 缓存 / 示例（与首页一致）
        weatherSource: '内置示例·非实时',
        currentInfo: null,             // 实时实况补充 {temp, humidity, wind}

        // 展示用天气（初始为内置示例，实时/缓存到达后被替换）
        weatherView: {
            'Day 1': { icon: '☀', label: '晴', temp: '8~15°C', rain: 0.1, tip: '适合湖边步行', source: '内置示例·非实时' },
            'Day 2': { icon: '☂', label: '小雨', temp: '6~11°C', rain: 0.8, tip: '降雨概率 80%，户外建议调整', source: '内置示例·非实时' },
            'Day 3': { icon: '☁', label: '多云', temp: '7~13°C', rain: 0.2, tip: '体感舒适，适合展馆', source: '内置示例·非实时' },
        },
        // 内置示例常量（回退时恢复展示）
        demoWeather: {
            'Day 1': { icon: '☀', label: '晴', temp: '8~15°C', rain: 0.1, tip: '适合湖边步行', source: '内置示例·非实时' },
            'Day 2': { icon: '☂', label: '小雨', temp: '6~11°C', rain: 0.8, tip: '降雨概率 80%，户外建议调整', source: '内置示例·非实时' },
            'Day 3': { icon: '☁', label: '多云', temp: '7~13°C', rain: 0.2, tip: '体感舒适，适合展馆', source: '内置示例·非实时' },
        },
    },

    /** 本次会话内已获取的实时天气 {city: {data, current, source, live, fetchedAt}} */
    _weatherMap: {},

    onLoad: function () {
        var list = cityProfiles.listCities();
        this.setData({ cityList: list });
        this.build(list[0]);
        this.autoLocate();   // 进入即请求定位，自动展示当地天气
    },

    /**
     * 切回页面时用缓存兜底（与首页一致）：
     * 仅当本次会话无实时天气且未在定位中才执行，避免与 onLoad 的 autoLocate 竞态。
     */
    onShow: function () {
        if (!this.data.weatherLive && !this.data.locating) this.loadWeatherFromCache();
    },

    /**
     * 按城市构造画像并刷新展示。
     * 天气优先级：本会话实时结果 > 本机缓存 > 内置示例；徽章随之标为实时/缓存/示例。
     */
    build: function (city) {
        var st = store.getState();
        var live = this._weatherMap[city];
        var cached = st.weatherCache && st.weatherCache[city];
        var weather, source, badge, current = null, isLive = false;
        if (live) {
            weather = live.data; source = live.source; current = live.current || null; isLive = !!live.live;
            badge = isLive ? '实时' : '缓存';
        } else if (cached && cached.data) {
            weather = cached.data; source = (cached.source || '本机天气缓存') + '（缓存）';
            badge = '缓存';
        } else {
            weather = this.data.demoWeather; source = '内置示例·非实时';
            badge = '示例';
        }
        var profile = cityProfiles.buildProfile(city, weather, {
            timeWindows: (st.members || []).reduce(function (acc, m) {
                if (m.windows) acc[m.name] = m.windows;
                return acc;
            }, {}),
            roadRisks: st.scenarios || [],
        });
        this.setData({
            profile: profile,
            weatherView: weather,
            weatherSource: source,
            weatherLive: isLive,
            weatherBadge: badge,
            currentInfo: current,
        });
        this.buildCompare();
    },

    /**
     * 从本机 weatherCache 取 fetchedAt 最新的一条天气兜底（与首页一致）。
     * 缓存一律标为「缓存」，不冒充实时；把对应城市加入列表并选中，
     * 复用 build() 保持城市画像与五 tab 完整。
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
        var list = this.data.cityList.slice();
        var idx = list.indexOf(bestCity);
        if (idx < 0) { list.unshift(bestCity); idx = 0; }
        this.setData({
            cityList: list,
            cityIndex: idx,
            locationLabel: this.data.locationLabel && this.data.locationLabel !== '未开启定位'
                ? this.data.locationLabel : bestCity,
            locationSource: '本机天气缓存（离线兜底）',
        });
        this.build(bestCity);
    },

    pickCity: function (e) {
        var idx = Number(e.detail.value);
        this.setData({ cityIndex: idx });
        this.build(this.data.cityList[idx]);
    },

    /**
     * 自动定位 → 反向地理编码 → 拉实时天气；任一步失败则回退。
     */
    autoLocate: function () {
        var self = this;
        this.setData({ locating: true, geoError: '', geoDenied: false });
        weatherApi.getLocation().then(function (loc) {
            self.setData({ locationLabel: loc.lat.toFixed(3) + ', ' + loc.lon.toFixed(3), locationSource: '定位中…' });
            return weatherApi.reverseGeocode(loc.lat, loc.lon).then(function (geo) {
                self.setData({ locationLabel: geo.label, locationSource: geo.source });
                var city = geo.city || self.data.cityList[self.data.cityIndex];
                // 定位到的城市若不在列表，加入列表并选中，便于后续切换回看
                var list = self.data.cityList.slice();
                var idx = list.indexOf(city);
                if (idx < 0) { list.unshift(city); idx = 0; }
                return weatherApi.fetchWeather(loc.lat, loc.lon).then(function (w) {
                    self._weatherMap[city] = w;
                    // 写入本机缓存，断网时可回退，并标注来源
                    var st = store.getState();
                    var cache = Object.assign({}, st.weatherCache || {});
                    cache[city] = { fetchedAt: w.fetchedAt, data: w.data, source: w.source };
                    store.save({ weatherCache: cache });
                    self.setData({ cityList: list, cityIndex: idx, locating: false });
                    self.build(city);
                });
            });
        }).catch(function (err) {
            self.setData({ locating: false });
            // 与首页一致：失败时先用缓存兜底，再给出提示
            if (!self.data.weatherLive) self.loadWeatherFromCache();
            self.handleGeoError(err);
        });
    },

    /**
     * 定位/天气失败处理（与首页一致）：
     * 权限被拒改为行内提示 +「去设置」入口，不再弹窗打扰；
     * 其他失败仅标注来源回退。失败前已由 catch 尝试缓存兜底。
     */
    handleGeoError: function (err) {
        err = err || {};
        if (err.code === 'DENIED') {
            this.setData({
                locationLabel: this.data.locationLabel || '未开启定位',
                locationSource: '定位权限被拒绝',
                geoDenied: true,
                geoError: '定位权限被拒绝，显示缓存/示例天气',
            });
        } else {
            this.setData({
                geoDenied: false,
                locationSource: '定位失败·已回退',
                geoError: (err.message || '定位或天气获取失败') + '，显示缓存/示例天气',
            });
        }
    },

    /** 手动重新定位（状态条按钮） */
    relocate: function () { this.autoLocate(); },

    /** 权限被拒后去设置页授权，成功则重新定位（与首页一致） */
    goLocationSetting: function () {
        var self = this;
        weatherApi.openLocationSetting().then(function (ok) {
            if (ok) self.autoLocate();
        });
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
