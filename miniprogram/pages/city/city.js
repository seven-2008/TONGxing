/**
 * 城市分析页（次要功能 P1）
 * ============================================================
 * 对应设计文档第五章：城市环境画像 / 天气分析 / 车票与报价分析 /
 *   出行时间分析 / 路况风险分析 / 跨城市对比。
 *
 * 天气来源（按优先级）：实时定位天气 > 本机缓存 > 内置示例。
 *   - 进入页面自动请求定位授权，获取当前位置后拉实时天气并展示；
 *   - 拒绝授权 / 定位失败 / 网络失败时，自动回退到缓存或内置示例，
 *     并在界面如实标注来源，不冒充实时；
 *   - 报价为内置参考价，非实时成交价。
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

        // 定位状态（默认未开启）
        locating: false,     // 正在定位/拉取中
        locationLabel: '未开启定位',  // 当前位置描述（城市或经纬度）
        locationSource: '',  // 位置来源：实时定位 / 内置坐标匹配（离线回退） / 定位失败·已回退
        geoError: '',        // 错误提示（拒绝时引导去设置）
        weatherLive: false,  // 当前展示的是否为实时天气
        weatherSource: '内置示例·非实时',
        currentInfo: null,   // 实时实况补充 {temp, humidity, wind}

        // 展示用天气（初始为内置示例，实时到达后被替换）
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
     * 按城市构造画像并刷新展示。
     * 天气优先级：本会话实时结果 > 本机缓存 > 内置示例。
     */
    build: function (city) {
        var st = store.getState();
        var live = this._weatherMap[city];
        var cached = st.weatherCache && st.weatherCache[city];
        var weather, source, current = null, isLive = false;
        if (live) {
            weather = live.data; source = live.source; current = live.current || null; isLive = !!live.live;
        } else if (cached && cached.data) {
            weather = cached.data; source = cached.source || '本机天气缓存';
        } else {
            weather = this.data.demoWeather; source = '内置示例·非实时';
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
            currentInfo: current,
        });
        this.buildCompare();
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
        this.setData({ locating: true, geoError: '' });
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
            self.handleGeoError(err);
        });
    },

    /**
     * 定位/天气失败处理：区分「权限被拒」与「其他失败」。
     * 权限被拒时弹窗引导去设置；其他失败保持回退数据，不打扰用户。
     */
    handleGeoError: function (err) {
        var self = this;
        err = err || {};
        if (err.code === 'DENIED') {
            this.setData({ locationLabel: '未开启定位', locationSource: '定位权限被拒绝', geoError: '定位权限被拒绝，当前显示示例/缓存天气' });
            wx.showModal({
                title: '需要定位权限',
                content: '允许后可自动显示您当前位置的实时天气；拒绝则继续使用示例或缓存天气。',
                confirmText: '去设置',
                cancelText: '暂不',
                success: function (r) {
                    if (r.confirm) {
                        weatherApi.openLocationSetting().then(function (ok) {
                            if (ok) self.autoLocate();
                        });
                    }
                },
            });
        } else {
            var msg = err.message || '定位或天气获取失败';
            this.setData({ locationSource: '定位失败·已回退', geoError: msg + '，当前显示示例/缓存天气' });
        }
    },

    /** 手动重新定位（顶部按钮） */
    relocate: function () {
        this.autoLocate();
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
