/**
 * 方案页（核心功能 P0）—— 可行旅游方案生成 + 方案对比与用户确认
 * ============================================================
 * 链路（设计文档四 + 二（二）核心 P0）：
 *   要素确认 → 硬约束过滤 → 加权评分 → 候选方案(≤3) → 查看依据/修正 → 投票 → 一键确定归档
 *
 * 数据来源：extract.js 抽取的字段（用户已可修正）+ city-profiles.js 城市画像 + plan-engine.js 引擎。
 * 地点块额外接入 weather-api.js 的真实定位与反向地理编码，并在地点下方展示微信原生真实地图；
 * 定位成功时真实地点写回「地点」字段、实时天气写入 weatherCache，供 generate() 直接消费。
 * 除地点块外，其余本地计算与报价边界不变（报价为参考价，界面逐项标注）。
 */
var store = require('../../utils/local-store');
var extract = require('../../utils/extract');
var cityProfiles = require('../../utils/city-profiles');
var engine = require('../../utils/plan-engine');
var tripApi = require('../../utils/trip-api');
var weatherApi = require('../../utils/weather-api');
var poiApi = require('../../utils/poi-api');
var ticketParser = require('../../utils/ticket-parser');
var chinaRegions = require('../../utils/china-regions');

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

        // 真实地点与地图（仅影响「地点」输入块，不改动其他字段与引擎）
        locLive: false,      // 是否拿到真实定位（反向地理编码成功）
        locDenied: false,    // 定位权限是否被拒
        locating: false,     // 定位中，防重复点击
        locLabel: '',        // 真实地址文字（省市区或最近城市）
        locCity: '',         // 真实城市名（用于「地点」字段与内置城市对齐）
        locSource: '',       // 地点来源说明
        locBadge: '未定位',  // 实时 / 内置回退 / 省市选择 / 内置坐标 / 手动地点 / 未授权
        locLatLon: '',       // 经纬度展示
        userLat: 0,          // 设备真实定位纬度（wx.getLocation 成功时写入，不随目的地切换而变）
        userLon: 0,          // 设备真实定位经度
        userLocOk: false,    // 是否拿到设备真实定位（用于「距当前位置」距离）

        // 地点折叠面板（全国省市两级选择，仿照时间行）
        locationOpen: false,       // 折叠面板是否展开
        locationSummary: '未设置，点「展开设置」选择省市', // 字段行摘要
        provinceList: [],          // 省级行政区名称（34 个）
        provinceIndex: -1,         // 当前选中的省下标
        regionCities: [],          // 当前省下的城市（对象数组 {name, lat, lon}）
        regionCityNames: [],       // 当前省下的城市名（纯字符串数组，供 picker 直接渲染，避免对象数组兼容问题）
        regionCityIndex: -1,       // 当前选中的城市下标
        locationDraftProvince: '', // 面板草稿：省全称
        locationDraftCity: '',     // 面板草稿：市名
        locationDraftDetail: '',   // 面板草稿：详细地点（选填，区县/景区/商圈/街道）
        locationDetail: '',        // 已应用的详细地点
        locationErr: '',           // 行内校验提示
        locMsg: '',          // 行内提示（不弹窗）
        mapLat: 30.27,       // 地图中心纬度（默认常驻城市，定位后更新为真实坐标）
        mapLon: 120.15,      // 地图中心经度
        mapScale: 13,
        mapMarkers: [],      // 地图标记点：当前位置 + 偏好命中门店

        // 偏好落地 · 目的地具体门店/景点（结果展示 + 地图标记）
        poiList: [],         // 命中场所明细（美食 + 景点，扁平数组，供地图标记）
        poiSource: '',       // 场所数据来源（实时 POI / 内置真实场所库）
        poiLive: false,      // 是否实时 POI
        poiFallbackText: '', // 无精确命中时的同类建议
        poiKeyword: '',      // 当前偏好摘要（展示用）
        poiNote: '',         // 城市未收录 / 无匹配时的说明

        // 偏好折叠面板（美食可多个 + 景点类型可选「其他」输入或推荐 + 地图选点）
        prefOpen: false,           // 折叠面板是否展开
        prefSummary: '未设置，点「展开设置」添加美食或景点类型', // 字段行摘要（已应用）
        prefFoods: [],             // 已添加的美食偏好（多个）
        prefFoodInput: '',         // 美食输入框草稿
        prefSpotTypes: [],         // 已选景点类型：历史类 / 人文类 / 自然景观 / 其他
        prefOtherInput: '',        // 选择「其他」后输入的自定义类型
        prefOtherMode: '',         // 'input'（按输入）| 'recommend'（推荐）
        prefPicks: [],             // 地图选点 [{id, name, address, lat, lon, kind:'food'|'spot'}]
        prefExtras: [],            // 其他偏好（如 拍照 / 亲子，来自灵感抽取，可保留）
        prefErr: '',               // 行内校验提示
        prefPreview: '',           // 面板内实时预览
        prefOtherOn: false,        // 是否选中「其他」（WXML 直接读取）
        spotTypeOptions: [
            { key: '历史类', desc: '古迹 / 古镇 / 城墙 / 纪念馆', on: false },
            { key: '人文类', desc: '博物馆 / 老街 / 寺庙 / 校园', on: false },
            { key: '自然景观', desc: '山水 / 湖泊 / 海滩 / 湿地', on: false },
            { key: '其他', desc: '主题乐园 / 动物园等，可自定义或推荐', on: false },
        ],

        // 交通折叠面板 + 车票图片自动识别（仅影响「交通」输入块与每日时间轴）
        transportOpen: false,      // 交通折叠面板是否展开（仿照时间面板）
        transportDraft: '',        // 面板内交通草稿（文字 / 识别结果）
        transportSummary: '未设置，点「展开设置」添加车票或填写交通', // 字段行摘要
        ticketImages: [],      // [{id, tempPath, fileID, status, text, err}]
        tickets: [],           // 结构化票据 [{type, code, from, to, departDate, departTime, arriveTime, price, seat}]
        ticketBusy: false,     // 上传/识别中，防重复点击
        ticketMsg: '',         // 行内状态提示
        ticketEditOpen: false, // 手动校对面板
        ticketEditText: '',    // 手动校对文本

        // 时间折叠选择器（只影响「时间」输入行，其余字段保持原样）
        timeOpen: false,          // 折叠面板是否展开
        timeStart: '',            // 开始日期 YYYY-MM-DD
        timeEnd: '',              // 结束日期 YYYY-MM-DD
        timeHasClock: false,      // 是否填写具体起止时间（选填）
        timeStartClock: '09:00',  // 每日开始时间
        timeEndClock: '20:00',    // 每日结束时间
        timeSummary: '未设置，点「展开设置」选起止日期', // 字段行摘要（已应用）
        timeDraft: '请选择开始与结束日期',              // 面板内实时预览
        timeDays: 0,              // 预览天数
        timeErr: '',              // 行内校验提示
    },

    onLoad: function () {
        try {
            var st = store.getState();
            // 恢复本机已加入的协同行程索引
            this.setData({ cloudTrip: st.cloudTrip || null });
            // 地图初值取常驻城市坐标，避免定位前地图空白；随后自动请求真实定位
            var d = cityProfiles.coords((st.settings && st.settings.defaultCity) || '') || { city: '杭州', lat: 30.27, lon: 120.15 };
            this.setData({ mapLat: d.lat, mapLon: d.lon, mapMarkers: this.makeMarkers(d.lat, d.lon, d.city) });
            this.autoLocate();
        } catch (err) {
            // 初始化异常就地提示，避免整页白屏且便于定位原因
            this.setData({ locMsg: '页面初始化异常：' + ((err && err.message) || '未知错误'), locating: false });
            wx.showToast({ title: '方案页初始化异常', icon: 'none' });
        }
    },

    onShow: function () {
        try {
            this.loadFields();
            // 已加入行程：每次进页面静默拉取云端最新数据
            if (this.data.cloudTrip && this.data.cloudTrip.id) this.refreshCloud(true);
        } catch (err) {
            this.setData({ locMsg: '读取本地数据异常：' + ((err && err.message) || '未知错误') });
        }
    },

    /* ==================== 真实地点与地图（仅地点块） ==================== */

    /**
     * 构造地图标记数组：0 号为当前位置/城市中心，1..n 为偏好命中的具体门店。
     * 微信 <map> 默认图标无需额外资源；callout 让用户在地图上直接看到店名。
     */
    makeMarkers: function (lat, lon, name, pois) {
        var markers = [{ id: 0, latitude: lat, longitude: lon, name: name || '当前位置', zIndex: 10 }];
        (pois || this.data.poiList || []).forEach(function (p, idx) {
            if (!p.lat || !p.lon) return;
            markers.push({
                id: idx + 1,
                latitude: p.lat,
                longitude: p.lon,
                name: p.name,
                zIndex: 5,
                callout: {
                    content: p.name,
                    display: 'BYCLICK',
                    padding: 8,
                    borderRadius: 8,
                    bgColor: '#ffffff',
                    color: '#1f2329',
                    fontSize: 11,
                },
            });
        });
        return markers;
    },

    /** 定位或门店列表变更后刷新地图标记 */
    refreshMarkers: function () {
        this.setData({
            mapMarkers: this.makeMarkers(this.data.mapLat, this.data.mapLon, this.data.locLabel || '目的地'),
        });
    },

    /**
     * 自动真实定位：wx.getLocation(gcj02) → 反向地理编码得真实城市 → 拉实时天气。
     * 天气失败不阻塞地点与地图；权限拒绝只给行内提示与「去设置」，不反复弹窗。
     */
    autoLocate: function () {
        var self = this;
        if (this.data.locating) return;
        this.setData({ locating: true, locMsg: '', locDenied: false });
        weatherApi.getLocation().then(function (loc) {
            return weatherApi.reverseGeocode(loc.lat, loc.lon).then(function (geo) {
                return weatherApi.fetchWeather(loc.lat, loc.lon).then(function (w) {
                    return { loc: loc, geo: geo, weather: w };
                }).catch(function () {
                    return { loc: loc, geo: geo, weather: null };
                });
            });
        }).then(function (r) {
            self.applyRealLocation(r.loc, r.geo, r.weather);
        }).catch(function (err) {
            var denied = !!(err && err.code === 'DENIED');
            self.setData({
                locating: false,
                locDenied: denied,
                locBadge: denied ? '未授权' : '定位失败',
                locMsg: denied ? '定位权限被拒绝，可点「去设置」或展开「地点」选择全国省市'
                    : ((err && err.message) || '定位失败，请展开「地点」选择城市'),
                locSource: '未获取实时定位',
            });
        });
    },

    /** 把真实定位结果写回「地点」字段、地图与天气缓存 */
    applyRealLocation: function (loc, geo, weather) {
        var realCity = (geo && geo.city) || '';
        var label = (geo && geo.label) || (loc.lat.toFixed(4) + ', ' + loc.lon.toFixed(4));
        var live = !!(geo && geo.live);
        var fields = (this.data.fields || []).map(function (f) {
            if (f.key !== '地点') return f;
            return {
                key: f.key,
                value: realCity || label,
                conf: 1,
                source: live ? '实时定位·反向地理编码' : '定位回退·内置坐标匹配',
                editable: true,
            };
        });
        // 实时天气按真实城市写入缓存，generate() 无需改动即可消费真实天气
        if (weather && weather.data && realCity) {
            var st = store.getState();
            st.weatherCache = st.weatherCache || {};
            st.weatherCache[realCity] = {
                fetchedAt: weather.fetchedAt || Date.now(),
                data: weather.data,
                source: weather.source,
                live: true,
            };
            store.save({ weatherCache: st.weatherCache });
        }
        // 持久化真实地点，避免 onShow 重新 loadFields 时回退到旧抽取值
        store.save({ extracted: fields });
        this.setData({
            fields: fields,
            locating: false,
            locLive: live,
            locDenied: false,
            locLabel: label,
            locCity: realCity,
            locSource: (geo && geo.source) || '内置坐标匹配（离线回退）',
            locBadge: live ? '实时' : '内置回退',
            locLatLon: loc.lat.toFixed(4) + ', ' + loc.lon.toFixed(4),
            // 设备真实定位：独立保存，用户改选其他目的地城市后仍用于「距当前位置」距离
            userLat: loc.lat,
            userLon: loc.lon,
            userLocOk: true,
            mapLat: loc.lat,
            mapLon: loc.lon,
            mapScale: 14,
            mapMarkers: this.makeMarkers(loc.lat, loc.lon, label),
            locMsg: live ? '' : '反向编码接口不可用，已按最近内置城市匹配',
        });
        this.syncCityIndex(fields);
        this.syncLocationFromFields(fields);
    },

    /**
     * 手动改地点或选省市时，让地图中心跟随所选城市。
     * 内置 8 城用内置坐标；其余全国城市回退全国省市表的城市中心 / 省级中心参考坐标。
     * 若输入与实时定位城市一致，保留真实定位点与「实时」徽章。
     */
    syncMapToCity: function (city, source, keepLive, detail) {
        if (keepLive) return;
        var c = cityProfiles.coords(city);
        if (!c) return;
        var prov = c.province || '';
        if (!prov) {
            var hit = chinaRegions.locate(city);
            if (hit) prov = hit.province.name;
        }
        var isPick = source === '省市选择' || source === '用户选择';
        var tail = detail ? (' · ' + detail) : '';
        var label = prov ? (prov + ' · ' + c.city + tail) : (c.city + tail + '（内置城市坐标）');
        this.setData({
            mapLat: c.lat,
            mapLon: c.lon,
            mapScale: 12,
            mapMarkers: this.makeMarkers(c.lat, c.lon, detail ? (c.city + ' · ' + detail) : c.city),
            locLive: false,
            locDenied: false,
            locCity: c.city,
            locBadge: isPick ? '省市选择' : '手动地点',
            locLabel: label,
            locSource: source || '手动填写',
            locLatLon: c.lat.toFixed(4) + ', ' + c.lon.toFixed(4),
            locMsg: '',
        });
    },

    /** 用微信原生地图打开某个真实地点（wx.openLocation，gcj02 坐标） */
    openPlaceOnMap: function (lat, lon, name, address) {
        var la = Number(lat);
        var lo = Number(lon);
        if (!la || !lo) {
            wx.showToast({ title: '该地点暂无参考坐标，可复制地址到地图 App 查看', icon: 'none' });
            return;
        }
        wx.openLocation({
            latitude: la,
            longitude: lo,
            name: name || '目的地',
            address: address || '',
            scale: 16,
        });
    },

    /** 点击地图上的场所标记：弹出地址与招牌/亮点，并可一键打开地图 */
    onMapMarkerTap: function (e) {
        var self = this;
        var id = e && e.detail && e.detail.markerId;
        var list = this.data.poiList || [];
        if (!id || id < 1 || id > list.length) return;
        var p = list[id - 1];
        var lines = [p.address];
        if (p.category) lines.push('类别：' + p.category);
        if (p.avgPrice !== null && p.avgPrice !== undefined) lines.push('人均参考 ¥' + p.avgPrice);
        if (p.ticket) lines.push('门票参考：' + p.ticket);
        if (p.signature) lines.push('招牌：' + p.signature);
        if (p.highlight) lines.push('亮点：' + p.highlight);
        // 同时展示两个距离：距当前位置（设备真实定位）与距城市中心
        if (p.originDistKm > 0) lines.push('距当前位置约 ' + p.originDistKm + ' km');
        if (p.cityDistKm > 0) lines.push('距城市中心约 ' + p.cityDistKm + ' km');
        if (!(p.originDistKm > 0) && !(p.cityDistKm > 0) && p.distanceKm) {
            lines.push('距' + (p.distanceFrom || '城市中心') + '约 ' + p.distanceKm + ' km');
        }
        wx.showModal({
            title: p.name,
            content: lines.join('\n'),
            confirmText: '地图查看',
            cancelText: '关闭',
            success: function (r) {
                if (r.confirm) self.openPlaceOnMap(p.lat, p.lon, p.name, p.address);
            },
        });
    },

    /** 回到页面顶部的地图，查看全部场所标记 */
    scrollToMap: function () {
        wx.pageScrollTo({ selector: '#locMap', duration: 300 });
    },

    /** 结果卡片上的「地图查看」按钮：直接打开该场所 */
    openPoiMap: function (e) {
        var ds = (e && e.currentTarget && e.currentTarget.dataset) || {};
        this.openPlaceOnMap(ds.lat, ds.lon, ds.name, ds.addr);
    },

    /** 结果卡片上的「复制地址」按钮 */
    copyPoiAddr: function (e) {
        var ds = (e && e.currentTarget && e.currentTarget.dataset) || {};
        var addr = ds.addr || '';
        if (!addr) return;
        wx.setClipboardData({
            data: addr,
            success: function () { wx.showToast({ title: '地址已复制', icon: 'success' }); },
        });
    },

    /** 点击「重新定位」重新获取真实地点 */
    relocate: function () { this.autoLocate(); },

    /** 权限被拒后打开微信设置页重新授权 */
    openLocSetting: function () {
        var self = this;
        weatherApi.openLocationSetting().then(function (ok) {
            if (ok) self.autoLocate();
            else self.setData({ locMsg: '仍未开启定位权限，可展开「地点」从全国省市中选择' });
        });
    },

    /* ==================== 地点折叠面板（全国省市两级选择） ==================== */

    /** 按「地点」字段值反推省市索引，并更新摘要与面板草稿 */
    syncLocationFromFields: function (fields) {
        var list = fields || this.data.fields || [];
        var lf = null;
        list.forEach(function (f) { if (f.key === '地点') lf = f; });
        var value = (lf && lf.value) ? String(lf.value).trim() : '';
        var detail = (lf && lf.detail) ? String(lf.detail).trim() : '';
        var pList = (this.data.provinceList && this.data.provinceList.length)
            ? this.data.provinceList : chinaRegions.provinceNames();
        var hit = value ? chinaRegions.locate(value) : null;
        var provinceName = hit ? hit.province.name : '';
        var cities = provinceName ? chinaRegions.citiesOf(provinceName) : [];
        var base = value
            ? ((lf && lf.province) ? (lf.province + ' · ' + value)
                : (hit ? (hit.province.name + ' · ' + value) : value))
            : '未设置，点「展开设置」选择省市';
        var summary = (value && detail) ? (base + ' · ' + detail) : base;
        this.setData({
            provinceList: pList,
            provinceIndex: hit ? hit.provinceIndex : -1,
            regionCities: cities,
            regionCityNames: cities.map(function (c) { return c.name; }),
            regionCityIndex: hit ? hit.cityIndex : -1,
            locationDraftProvince: provinceName,
            locationDraftCity: hit ? hit.city.name : '',
            locationDraftDetail: detail,
            locationDetail: detail,
            locationSummary: summary,
            locationErr: '',
        });
    },

    /** 展开/收起地点折叠面板；展开时同步当前地点，未设置则默认落在一个具体省市（不再显示空占位） */
    toggleLocationPanel: function () {
        var open = !this.data.locationOpen;
        if (open) {
            this.syncLocationFromFields();
            // 未设置地点时，默认落到当前定位城市（或常驻城市 / 杭州），保证面板直接显示具体地名
            if (!this.data.locationDraftProvince) {
                var st = store.getState();
                var seed = this.data.locCity || (st.settings && st.settings.defaultCity) || '杭州';
                var hit = chinaRegions.locate(seed) || chinaRegions.locate('杭州');
                if (hit) {
                    var cities = chinaRegions.citiesOf(hit.province.name);
                    this.setData({
                        provinceIndex: hit.provinceIndex,
                        regionCities: cities,
                        regionCityNames: cities.map(function (c) { return c.name; }),
                        regionCityIndex: hit.cityIndex,
                        locationDraftProvince: hit.province.name,
                        locationDraftCity: hit.city.name,
                        locationDraftDetail: '',
                    });
                }
            }
        }
        this.setData({ locationOpen: open, locationErr: '' });
    },

    /** 选择省级行政区：联动刷新城市列表并默认选中首个城市（通常为省会） */
    onProvinceChange: function (e) {
        var idx = Number(e.detail.value);
        var pList = (this.data.provinceList && this.data.provinceList.length)
            ? this.data.provinceList : chinaRegions.provinceNames();
        var name = pList[idx] || '';
        var cities = name ? chinaRegions.citiesOf(name) : [];
        this.setData({
            provinceList: pList,
            provinceIndex: idx,
            regionCities: cities,
            regionCityNames: cities.map(function (c) { return c.name; }),
            regionCityIndex: cities.length ? 0 : -1,
            locationDraftProvince: name,
            locationDraftCity: cities.length ? cities[0].name : '',
            locationDraftDetail: '',   // 换省后清空详细地点，避免「杭州西湖」错配到别的城市
            locationErr: '',
        });
    },

    /** 选择城市 */
    onRegionCityChange: function (e) {
        var idx = Number(e.detail.value);
        var city = this.data.regionCities[idx];
        this.setData({
            regionCityIndex: idx,
            locationDraftCity: city ? city.name : '',
            locationDraftDetail: '',   // 换城市后清空详细地点
            locationErr: '',
        });
    },

    /** 详细地点（选填）：区县 / 景区 / 商圈 / 街道，让地点落到具体地名 */
    onLocationDetailInput: function (e) {
        this.setData({ locationDraftDetail: (e && e.detail && e.detail.value) || '', locationErr: '' });
    },

    /** 应用省市选择：写回「地点」字段，地图中心跟随所选城市（省市选择不再标记为实时定位） */
    applyLocation: function () {
        if (this.data.provinceIndex < 0 || this.data.regionCityIndex < 0 || !this.data.locationDraftCity) {
            this.setData({ locationErr: '请先选择省份与城市' });
            return;
        }
        var province = this.data.locationDraftProvince;
        var city = this.data.locationDraftCity;
        var detail = String(this.data.locationDraftDetail || '').trim();
        var hit = chinaRegions.locate(city);
        var fields = (this.data.fields || []).map(function (f) {
            if (f.key !== '地点') return f;
            return {
                key: f.key,
                value: city,
                detail: detail,          // 具体地名（区县/景区/商圈），摘要与地图标注使用
                conf: 1,
                source: '全国省市选择',
                province: province,
                coordSource: hit ? hit.coordSource : '',
                editable: true,
            };
        });
        store.save({ extracted: fields });
        this.setData({ fields: fields, locationOpen: false, locationErr: '' });
        this.syncLocationFromFields(fields);
        this.syncMapToCity(city, '省市选择', false, detail);
        // 后台拉取所选城市实时天气写入缓存（失败静默），供生成方案时的天气维度使用
        if (hit && weatherApi && weatherApi.fetchWeather) {
            weatherApi.fetchWeather(hit.lat, hit.lon).then(function (w) {
                if (!w || !w.data) return;
                var st = store.getState();
                st.weatherCache = st.weatherCache || {};
                st.weatherCache[city] = { fetchedAt: w.fetchedAt || Date.now(), data: w.data, source: w.source, live: true };
                store.save({ weatherCache: st.weatherCache });
            }).catch(function () { /* 天气失败不阻塞地点选择 */ });
        }
        wx.showToast({ title: '地点已设为 ' + city + (detail ? ' · ' + detail : ''), icon: 'success' });
    },

    /** 面板内使用当前实时定位 */
    useCurrentLocation: function () {
        this.setData({ locationOpen: false, locationErr: '' });
        this.autoLocate();
    },

    /** 清空地点 */
    clearLocation: function () {
        var fields = (this.data.fields || []).map(function (f) {
            if (f.key !== '地点') return f;
            return { key: f.key, value: '', detail: '', conf: 0.3, source: '未设置，请展开选择省市或使用当前定位', editable: true };
        });
        store.save({ extracted: fields });
        this.setData({
            fields: fields,
            locationOpen: false,
            locationErr: '',
            provinceIndex: -1,
            regionCityIndex: -1,
            regionCities: [],
            regionCityNames: [],
            locationDraftProvince: '',
            locationDraftCity: '',
            locationDraftDetail: '',
            locationDetail: '',
            locationSummary: '未设置，点「展开设置」选择省市',
        });
    },

    /* ==================== 交通票据图片与自动识别 ==================== */

    /**
     * 选择车票/机票/行程单图片（拍照或相册，最多 3 张）。
     * 图片上传到云存储私有目录 tickets/{openid}/，仅用于识别，不公开分享。
     * 上传后自动触发云函数识别；云开发不可用时仍可手动校对。
     */
    addTicketImages: function () {
        var self = this;
        if (this.data.ticketBusy) return;
        wx.chooseMedia({
            count: 3,
            mediaType: ['image'],
            sourceType: ['album', 'camera'],
            sizeType: ['compressed'],
            success: function (res) {
                var files = (res && res.tempFiles) || [];
                if (!files.length) return;
                var st = store.getState();
                var openid = (st.profile && st.profile.openid) || 'local';
                var added = files.map(function (f, idx) {
                    return {
                        id: 'ti-' + Date.now() + '-' + idx,
                        tempPath: f.tempFilePath,
                        fileID: '',
                        status: '上传中',
                        text: '',
                        err: '',
                    };
                });
                var all = self.data.ticketImages.concat(added);
                self.setData({ ticketImages: all, ticketBusy: true, ticketMsg: '正在上传车票图片…' });

                var tasks = added.map(function (item, idx) {
                    if (!wx.cloud || !wx.cloud.uploadFile) {
                        item.status = '需校对';
                        item.err = '云存储不可用，请手动校对';
                        return Promise.resolve();
                    }
                    var ext = (item.tempPath.match(/\.(\w+)$/) || [,'jpg'])[1];
                    return wx.cloud.uploadFile({
                        cloudPath: 'tickets/' + openid + '/' + Date.now() + '_' + idx + '.' + ext,
                        filePath: item.tempPath,
                    }).then(function (up) {
                        item.fileID = up.fileID;
                        item.status = '待识别';
                    }).catch(function (e) {
                        item.status = '需校对';
                        item.err = (e && e.errMsg) || '上传失败';
                    });
                });
                Promise.all(tasks).then(function () {
                    self.setData({ ticketImages: all });
                    self.recognizeTickets();
                });
            },
        });
    },

    /** 调用 ticket 云函数识别车票图片，解析为结构化票据并写回「交通」字段 */
    recognizeTickets: function () {
        var self = this;
        var list = this.data.ticketImages || [];
        var ids = [];
        list.forEach(function (it) { if (it.fileID && !it.text) ids.push(it.fileID); });
        if (!ids.length || !wx.cloud || !wx.cloud.callFunction) {
            this.setData({ ticketBusy: false });
            this.applyTicketResults('云开发 AI 识别未启用，可点「手动校对」填写车票信息');
            return;
        }
        this.setData({ ticketMsg: '正在自动扫描车票信息…' });
        wx.cloud.callFunction({
            name: 'ticket',
            data: { action: 'recognize', fileIDs: ids },
        }).then(function (res) {
            var r = res && res.result || {};
            var texts = {};
            var errs = {};
            (r.data && r.data.results || []).forEach(function (x) { texts[x.fileID] = x.text; });
            (r.errors || []).forEach(function (x) { errs[x.fileID] = x.msg; });
            var next = (self.data.ticketImages || []).map(function (it) {
                if (texts[it.fileID]) {
                    return Object.assign({}, it, { text: texts[it.fileID], status: '已识别', err: '' });
                }
                if (errs[it.fileID]) {
                    return Object.assign({}, it, { status: '需校对', err: errs[it.fileID] });
                }
                return it;
            });
            self.setData({ ticketImages: next });
            self.applyTicketResults(r.ok ? '已自动扫描车票并优化时间规划，请核对识别结果' : ((r.msg || '识别未完成') + '，可手动校对'));
        }).catch(function (e) {
            var msg = (e && e.errMsg) || '云函数 ticket 未部署或调用失败';
            self.setData({
                ticketImages: (self.data.ticketImages || []).map(function (it) {
                    return it.fileID && !it.text ? Object.assign({}, it, { status: '需校对', err: msg }) : it;
                }),
            });
            self.applyTicketResults('自动识别暂不可用（' + msg + '），请点「手动校对」');
        });
    },

    /**
     * 汇总全部 OCR 文本 → 结构化票据 → 写回「交通」字段与本地存储。
     * 若行程时间尚未设置，则按票据日期自动填充起止日期。
     */
    applyTicketResults: function (msg) {
        var self = this;
        var list = this.data.ticketImages || [];
        var texts = [];
        list.forEach(function (it) { if (it.text) texts.push(it.text); });
        var fields = (this.data.fields || []).map(function (f) { return Object.assign({}, f); });
        var tf = null;
        fields.forEach(function (f) { if (f.key === '时间') tf = f; });
        var defaultDate = (tf && tf.timeRange && tf.timeRange.start) || '';
        var tickets = ticketParser.parseTickets(texts, { baseYear: new Date().getFullYear(), defaultDate: defaultDate });
        var transportText = ticketParser.ticketsToTransportText(tickets);

        fields = fields.map(function (f) {
            if (f.key !== '交通') return f;
            if (!tickets.length) return f;
            return Object.assign({}, f, {
                value: transportText,
                conf: 1,
                source: '车票图片识别（可手动校对）',
                editable: true,
                tickets: tickets,
            });
        });

        // 行程时间未设置时，按票据日期自动填入起止日期（不覆盖用户已选时间）
        var autoTimeMsg = '';
        if (tickets.length && tf && (!tf.value || /未设置/.test(tf.value))) {
            var dates = [];
            tickets.forEach(function (t) {
                if (t.departDate) dates.push(t.departDate);
                if (t.arriveDate) dates.push(t.arriveDate);
            });
            dates.sort();
            if (dates.length) {
                var start = dates[0];
                var end = dates[dates.length - 1];
                fields = fields.map(function (f) {
                    if (f.key !== '时间') return f;
                    return Object.assign({}, f, {
                        value: start + ' ~ ' + end,
                        conf: 1,
                        source: '按车票日期自动填充',
                        timeRange: { start: start, end: end, startTime: '', endTime: '' },
                    });
                });
                autoTimeMsg = '，并已按车票日期填入出行时间';
            }
        }

        // 持久化：不保存临时路径，避免下次进入失效
        var persisted = list.map(function (it) {
            return {
                id: it.id,
                fileID: it.fileID,
                status: it.status,
                text: it.text,
                err: it.err,
            };
        });
        store.save({ extracted: fields, tickets: tickets, ticketImages: persisted });
        this.setData({
            fields: fields,
            tickets: tickets,
            ticketBusy: false,
            ticketMsg: (msg || '') + (tickets.length ? ('，识别到 ' + tickets.length + ' 段行程' + autoTimeMsg) : ''),
        });
        this.syncTimeFromFields(fields);
        this.syncTransportFromFields(fields);
    },

    /** 预览车票原图 */
    previewTicketImage: function (e) {
        var id = e.currentTarget.dataset.id;
        var list = this.data.ticketImages || [];
        var urls = [];
        var current = '';
        list.forEach(function (it) {
            var u = it.tempPath || it.tempFileURL || it.fileID;
            if (!u) return;
            urls.push(u);
            if (it.id === id) current = u;
        });
        if (urls.length) wx.previewImage({ urls: urls, current: current || urls[0] });
    },

    /** 删除某张车票图片并重新解析剩余票据 */
    removeTicketImage: function (e) {
        var id = e.currentTarget.dataset.id;
        var next = (this.data.ticketImages || []).filter(function (it) { return it.id !== id; });
        this.setData({ ticketImages: next });
        this.applyTicketResults('已移除该票据');
    },

    /** 打开/收起手动校对面板 */
    toggleTicketEdit: function () {
        var open = !this.data.ticketEditOpen;
        var text = '';
        if (open) {
            (this.data.ticketImages || []).forEach(function (it) { if (it.text) text += (text ? '\n' : '') + it.text; });
        }
        this.setData({ ticketEditOpen: open, ticketEditText: text });
    },

    onTicketEditInput: function (e) {
        this.setData({ ticketEditText: e.detail.value });
    },

    /** 应用手动校对的票据文本，重新解析并优化时间轴 */
    applyTicketEdit: function () {
        var text = String(this.data.ticketEditText || '').trim();
        if (!text) { this.setData({ ticketMsg: '请先粘贴或输入车票信息' }); return; }
        var next = (this.data.ticketImages || []).filter(function (it) { return it.id !== 'ticket-manual'; });
        next.push({ id: 'ticket-manual', tempPath: '', fileID: '', status: '已校对', text: text, err: '' });
        this.setData({ ticketImages: next, ticketEditOpen: false });
        this.applyTicketResults('已按校对内容更新车票信息');
    },

    /* ==================== 偏好折叠面板（美食多个 + 景点类型 + 地图选点） ==================== */

    /** 允许的景点类型 */
    isSpotTypeKey: function (t) {
        return ['历史类', '人文类', '自然景观', '其他'].indexOf(t) >= 0;
    },

    /** 生成景点类型选项的选中态数组（WXML 不支持 indexOf，统一在 JS 里算好） */
    buildSpotTypeOptions: function (types) {
        var list = types || [];
        return (this.data.spotTypeOptions || []).map(function (o) {
            return { key: o.key, desc: o.desc, on: list.indexOf(o.key) >= 0 };
        });
    },

    /** 把一段文本按常见分隔符拆成偏好词 */
    splitPrefTokens: function (text) {
        return String(text || '').split(/[\s,，、;；/|]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    },

    /**
     * 生成偏好摘要文案：
     *   「美食：杭帮菜、火锅 · 景点：历史类、其他·推荐 · 其他偏好：拍照（含地图选点 1 处）」
     */
    buildPrefSummary: function (foods, spotTypes, other, otherMode, extras, picks) {
        var parts = [];
        if (foods && foods.length) parts.push('美食：' + foods.join('、'));
        if (spotTypes && spotTypes.length) {
            var st = spotTypes.map(function (t) {
                if (t !== '其他') return t;
                if (otherMode === 'recommend') return '其他·推荐';
                return other ? ('其他·' + other) : '其他';
            });
            parts.push('景点：' + st.join('、'));
        }
        if (extras && extras.length) parts.push('其他偏好：' + extras.join('、'));
        var sum = parts.join(' · ');
        if (!sum) return '未设置，点「展开设置」添加美食或景点类型';
        if (picks && picks.length) sum += '（含地图选点 ' + picks.length + ' 处）';
        return sum;
    },

    /** 从「偏好」字段回填折叠面板：优先结构化 prefData，兼容旧版自由文本 */
    syncPreferenceFromFields: function (fields) {
        var list = fields || this.data.fields || [];
        var pf = null;
        list.forEach(function (f) { if (f.key === '偏好') pf = f; });
        var pd = (pf && pf.prefData) || null;
        var foods = [];
        var spotTypes = [];
        var other = '';
        var otherMode = '';
        var picks = [];
        var extras = [];
        var self = this;
        if (pd) {
            foods = (pd.foods || []).slice();
            spotTypes = (pd.spotTypes || []).filter(function (t) { return self.isSpotTypeKey(t); });
            other = pd.other || '';
            otherMode = pd.otherMode === 'recommend' ? 'recommend' : (pd.otherMode === 'input' ? 'input' : '');
            picks = (pd.picks || []).slice();
            extras = (pd.extras || []).slice();
        } else if (pf && pf.value) {
            // 兼容旧版文本偏好（灵感抽取 / 手动输入）：按关键词归类到面板
            var toks = this.splitPrefTokens(pf.value);
            toks.forEach(function (t) {
                if (self.isSpotTypeKey(t)) { if (spotTypes.indexOf(t) < 0) spotTypes.push(t); return; }
                if (/^(人文历史|历史|人文)$/.test(t)) { if (spotTypes.indexOf('人文类') < 0) spotTypes.push('人文类'); return; }
                if (/^(自然|自然风光|山水)$/.test(t)) { if (spotTypes.indexOf('自然景观') < 0) spotTypes.push('自然景观'); return; }
                if (/^(当地)?美食$|^吃$|^吃的$/.test(t)) { if (foods.indexOf('当地美食') < 0) foods.push('当地美食'); return; }
                if (/^(拍照|亲子|放松慢游|户外徒步|早起避峰)$/.test(t)) { if (extras.indexOf(t) < 0) extras.push(t); return; }
                if (foods.indexOf(t) < 0) foods.push(t);
            });
        }
        var base = this.buildPrefSummary(foods, spotTypes, other, otherMode, extras, []);
        var summary = this.buildPrefSummary(foods, spotTypes, other, otherMode, extras, picks);
        // 未设置任何偏好时保持提示文案
        if (!foods.length && !spotTypes.length && !picks.length) summary = '未设置，点「展开设置」添加美食或景点类型';
        this.setData({
            prefFoods: foods,
            prefSpotTypes: spotTypes,
            prefOtherInput: other,
            prefOtherMode: otherMode,
            prefPicks: picks,
            prefExtras: extras,
            spotTypeOptions: this.buildSpotTypeOptions(spotTypes),
            prefOtherOn: spotTypes.indexOf('其他') >= 0,
            prefSummary: summary,
            prefErr: '',
            prefPreview: base,
        });
    },

    /** 面板内实时预览（草稿状态，不写回字段） */
    refreshPrefPreview: function () {
        var base = this.buildPrefSummary(
            this.data.prefFoods, this.data.prefSpotTypes,
            this.data.prefOtherInput, this.data.prefOtherMode,
            this.data.prefExtras, this.data.prefPicks
        );
        this.setData({ prefPreview: base });
    },

    /** 展开/收起偏好折叠面板 */
    togglePreferencePanel: function () {
        var open = !this.data.prefOpen;
        if (open) this.syncPreferenceFromFields();
        this.setData({ prefOpen: open, prefErr: '' });
    },

    /** 美食输入框输入（不立即加入，点「添加」或回车加入） */
    onPrefFoodInput: function (e) {
        this.setData({ prefFoodInput: (e && e.detail && e.detail.value) || '', prefErr: '' });
    },

    /** 添加一个或多个美食偏好（支持输入「杭帮菜、火锅」一次添加两项） */
    addPrefFood: function () {
        var tokens = this.splitPrefTokens(this.data.prefFoodInput);
        if (!tokens.length) {
            this.setData({ prefErr: '请输入美食名称或菜系，例如 杭帮菜、火锅、小龙虾' });
            return;
        }
        var foods = (this.data.prefFoods || []).slice();
        tokens.forEach(function (t) {
            if (foods.indexOf(t) < 0 && foods.length < 8) foods.push(t);
        });
        this.setData({ prefFoods: foods, prefFoodInput: '', prefErr: '' });
        this.refreshPrefPreview();
    },

    /** 快捷添加「当地美食」：不指定菜系，按目的地附近独立门店推荐（来自「🍜 当地美食推荐」按钮） */
    quickAddPrefFood: function (e) {
        var word = (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.word) || '当地美食';
        var foods = (this.data.prefFoods || []).slice();
        if (foods.indexOf(word) < 0) {
            if (foods.length >= 8) {
                this.setData({ prefErr: '最多添加 8 项美食偏好，可先删除不用的标签' });
                return;
            }
            foods.push(word);
        }
        this.setData({ prefFoods: foods, prefErr: '' });
        this.refreshPrefPreview();
    },

    /** 删除某个已添加的美食偏好 */
    removePrefFood: function (e) {
        var idx = Number(e.currentTarget.dataset.idx);
        var foods = (this.data.prefFoods || []).filter(function (_, i) { return i !== idx; });
        this.setData({ prefFoods: foods, prefErr: '' });
        this.refreshPrefPreview();
    },

    /** 选择/取消景点类型（可多选）；取消「其他」时清空其输入与推荐状态 */
    togglePrefSpotType: function (e) {
        var t = e.currentTarget.dataset.type;
        if (!this.isSpotTypeKey(t)) return;
        var types = (this.data.prefSpotTypes || []).slice();
        var at = types.indexOf(t);
        if (at >= 0) types.splice(at, 1);
        else types.push(t);
        var patch = {
            prefSpotTypes: types,
            spotTypeOptions: this.buildSpotTypeOptions(types),
            prefOtherOn: types.indexOf('其他') >= 0,
            prefErr: '',
        };
        if (t === '其他' && at >= 0) {
            patch.prefOtherInput = '';
            patch.prefOtherMode = '';
        }
        this.setData(patch);
        this.refreshPrefPreview();
    },

    /** 「其他」类型的自定义输入：一旦输入内容即按输入检索 */
    onPrefOtherInput: function (e) {
        var val = (e && e.detail && e.detail.value) || '';
        var mode = this.data.prefOtherMode;
        if (String(val).trim()) mode = 'input';
        else if (mode === 'input') mode = '';
        this.setData({ prefOtherInput: val, prefOtherMode: mode, prefErr: '' });
        this.refreshPrefPreview();
    },

    /** 选择「其他」后点击「推荐」：由系统推荐当地热门景点 */
    usePrefOtherRecommend: function () {
        var types = (this.data.prefSpotTypes || []).slice();
        if (types.indexOf('其他') < 0) types.push('其他');
        this.setData({
            prefSpotTypes: types,
            spotTypeOptions: this.buildSpotTypeOptions(types),
            prefOtherOn: true,
            prefOtherInput: '',
            prefOtherMode: 'recommend',
            prefErr: '',
        });
        this.refreshPrefPreview();
    },

    /**
     * 从微信原生地图选点（美食店 / 景点）：
     * 调起 wx.chooseLocation，拿到真实名称、地址与坐标，应用后直接进入结果与地图标记。
     */
    pickPreferenceOnMap: function (e) {
        var self = this;
        var kind = (e.currentTarget.dataset.kind === 'spot') ? 'spot' : 'food';
        wx.chooseLocation({
            success: function (res) {
                if (!res || !res.name) {
                    self.setData({ prefErr: '未选择有效地点，请在地图上点选具体位置' });
                    return;
                }
                var picks = (self.data.prefPicks || []).slice();
                if (picks.length >= 6) {
                    self.setData({ prefErr: '最多添加 6 个地图选点，可先删除不用的地点' });
                    return;
                }
                picks.push({
                    id: 'pick-' + Date.now(),
                    name: res.name,
                    address: res.address || (res.name + '（地图选点）'),
                    lat: res.latitude,
                    lon: res.longitude,
                    kind: kind,
                });
                self.setData({ prefPicks: picks, prefErr: '' });
                self.refreshPrefPreview();
                wx.showToast({ title: '已添加：' + res.name, icon: 'none' });
            },
            fail: function (err) {
                var msg = (err && err.errMsg) || '';
                if (/cancel/.test(msg)) return; // 用户主动取消不提示
                self.setData({ prefErr: '地图选点未完成：需要位置权限，请在设置中允许后重试' });
            },
        });
    },

    /** 删除某个地图选点 */
    removePrefPick: function (e) {
        var id = e.currentTarget.dataset.id;
        var picks = (this.data.prefPicks || []).filter(function (p) { return p.id !== id; });
        this.setData({ prefPicks: picks, prefErr: '' });
        this.refreshPrefPreview();
    },

    /** 删除某个「其他偏好」（来自灵感抽取的 拍照/亲子 等） */
    removePrefExtra: function (e) {
        var idx = Number(e.currentTarget.dataset.idx);
        var extras = (this.data.prefExtras || []).filter(function (_, i) { return i !== idx; });
        this.setData({ prefExtras: extras, prefErr: '' });
        this.refreshPrefPreview();
    },

    /** 应用偏好：写回「偏好」字段（value 摘要 + prefData 结构化），供生成方案与真实场所检索 */
    applyPreference: function () {
        var foods = (this.data.prefFoods || []).slice();
        var types = (this.data.prefSpotTypes || []).slice();
        var picks = (this.data.prefPicks || []).slice();
        var extras = (this.data.prefExtras || []).slice();
        var hasOther = types.indexOf('其他') >= 0;
        var other = String(this.data.prefOtherInput || '').trim();
        var mode = this.data.prefOtherMode;
        if (hasOther && mode !== 'recommend' && !other) {
            this.setData({ prefErr: '已选择「其他」：请输入具体类型（如 主题乐园、动物园），或点击「推荐」由系统推荐当地热门景点' });
            return;
        }
        if (!foods.length && !types.length && !picks.length) {
            this.setData({ prefErr: '请至少添加一项美食（如 杭帮菜），或选择一种景点类型' });
            return;
        }
        if (hasOther && mode !== 'recommend' && other) mode = 'input';
        var prefData = {
            foods: foods,
            spotTypes: types,
            other: hasOther ? other : '',
            otherMode: hasOther ? mode : '',
            picks: picks,
            extras: extras,
        };
        // 字段 value 只保存基础摘要（不含「地图选点 N 处」提示），避免评分拆词混入噪声
        var baseSummary = this.buildPrefSummary(foods, types, prefData.other, prefData.otherMode, extras, []);
        var displaySummary = this.buildPrefSummary(foods, types, prefData.other, prefData.otherMode, extras, picks);
        var fields = (this.data.fields || []).map(function (f) {
            if (f.key !== '偏好') return f;
            return {
                key: f.key,
                value: baseSummary,
                conf: 1,
                source: '偏好面板（美食 + 景点类型 + 地图选点）',
                editable: true,
                prefData: prefData,
            };
        });
        store.save({ extracted: fields });
        this.setData({
            fields: fields,
            prefOpen: false,
            prefErr: '',
            prefSummary: displaySummary,
            prefPreview: baseSummary,
        });
        wx.showToast({ title: '偏好已应用', icon: 'success' });
    },

    /** 清空偏好面板与字段 */
    clearPreference: function () {
        var fields = (this.data.fields || []).map(function (f) {
            if (f.key !== '偏好') return f;
            return { key: f.key, value: '', conf: 0.3, source: '未设置，请展开「偏好」添加', editable: true };
        });
        store.save({ extracted: fields });
        this.setData({
            fields: fields,
            prefOpen: false,
            prefFoods: [],
            prefFoodInput: '',
            prefSpotTypes: [],
            prefOtherInput: '',
            prefOtherMode: '',
            prefPicks: [],
            prefExtras: [],
            prefErr: '',
            prefPreview: '',
            prefOtherOn: false,
            spotTypeOptions: this.buildSpotTypeOptions([]),
            prefSummary: '未设置，点「展开设置」添加美食或景点类型',
        });
        wx.showToast({ title: '偏好已清空', icon: 'success' });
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
        this.setData({
            fields: fields,
            cityList: cityProfiles.listCities(),
            provinceList: chinaRegions.provinceNames(),
            tickets: st.tickets || [],
            ticketImages: st.ticketImages || [],
        });
        this.syncCityIndex(fields);
        this.syncLocationFromFields(fields);
        this.syncTimeFromFields(fields);
        this.syncTransportFromFields(fields);
        // 偏好面板展开期间不覆盖草稿（如地图选点返回触发 onShow 时，未应用的草稿不能丢）
        if (!this.data.prefOpen) this.syncPreferenceFromFields(fields);
        this.refreshTicketUrls();
    },

    /** 为持久化的私有云存储票据换取临时展示链接 */
    refreshTicketUrls: function () {
        var self = this;
        var ids = [];
        (this.data.ticketImages || []).forEach(function (it) { if (it.fileID) ids.push(it.fileID); });
        if (!ids.length || !wx.cloud || !wx.cloud.getTempFileURL) return;
        wx.cloud.getTempFileURL({ fileList: ids }).then(function (res) {
            var urls = {};
            (res && res.fileList || []).forEach(function (x) { urls[x.fileID] = x.tempFileURL; });
            self.setData({
                ticketImages: (self.data.ticketImages || []).map(function (it) {
                    return urls[it.fileID] ? Object.assign({}, it, { tempFileURL: urls[it.fileID] }) : it;
                }),
            });
        }).catch(function () { /* 临时链接失败不影响已识别票据信息 */ });
    },

    /* ==================== 时间折叠选择器（年-月-日 + 选填具体时间） ==================== */

    /** 从「时间」字段回填选择器：优先结构化 timeRange，兼容旧版自由文本 */
    syncTimeFromFields: function (fields) {
        var list = fields || this.data.fields || [];
        var tf = null;
        list.forEach(function (f) { if (f.key === '时间') tf = f; });
        var today = extract.formatISODate(new Date());
        var tomorrow = extract.addDays(today, 1);
        var range = (tf && tf.timeRange) || extract.parseDateRange(tf && tf.value);
        var start = (range && range.start) || today;
        var end = (range && range.end) || tomorrow;
        var hasClock = !!(tf && tf.timeRange && tf.timeRange.startTime && tf.timeRange.endTime);
        var startClock = (tf && tf.timeRange && tf.timeRange.startTime) || '09:00';
        var endClock = (tf && tf.timeRange && tf.timeRange.endTime) || '20:00';
        var summary = (tf && tf.value) ? tf.value : '未设置，点「展开设置」选起止日期';
        this.setData({
            timeStart: start,
            timeEnd: end,
            timeHasClock: hasClock,
            timeStartClock: startClock,
            timeEndClock: endClock,
            timeSummary: summary,
            timeErr: '',
        });
        this.refreshTimeDraft();
    },

    /** 根据当前草稿计算预览文案与天数 */
    refreshTimeDraft: function () {
        var r = {
            start: this.data.timeStart,
            end: this.data.timeEnd,
            startTime: this.data.timeHasClock ? this.data.timeStartClock : '',
            endTime: this.data.timeHasClock ? this.data.timeEndClock : '',
        };
        var days = extract.expandDates(r.start, r.end).length;
        var draft = r.start ? extract.formatDateRange(r) : '请选择开始与结束日期';
        this.setData({ timeDraft: draft, timeDays: days });
    },

    /** 展开/收起时间折叠面板 */
    toggleTimePanel: function () {
        var open = !this.data.timeOpen;
        if (open) this.syncTimeFromFields();
        this.setData({ timeOpen: open, timeErr: '' });
    },

    /** 选择开始日期：若结束日期早于开始日期则自动对齐 */
    onTimeStartChange: function (e) {
        var start = e.detail.value;
        var end = this.data.timeEnd;
        if (end && end < start) end = start;
        this.setData({ timeStart: start, timeEnd: end, timeErr: '' });
        this.refreshTimeDraft();
    },

    /** 选择结束日期 */
    onTimeEndChange: function (e) {
        this.setData({ timeEnd: e.detail.value, timeErr: '' });
        this.refreshTimeDraft();
    },

    /** 开启/关闭具体时间（选填） */
    toggleTimeClock: function () {
        this.setData({ timeHasClock: !this.data.timeHasClock, timeErr: '' });
        this.refreshTimeDraft();
    },

    onTimeStartClockChange: function (e) {
        this.setData({ timeStartClock: e.detail.value, timeErr: '' });
        this.refreshTimeDraft();
    },

    onTimeEndClockChange: function (e) {
        this.setData({ timeEndClock: e.detail.value, timeErr: '' });
        this.refreshTimeDraft();
    },

    /** 应用选好的起止日期与具体时段，写回「时间」字段 */
    applyTimeRange: function () {
        var start = this.data.timeStart;
        var end = this.data.timeEnd || start;
        if (!start) { this.setData({ timeErr: '请先选择开始日期' }); return; }
        if (end < start) { this.setData({ timeErr: '结束日期不能早于开始日期' }); return; }
        var hasClock = this.data.timeHasClock;
        if (hasClock && this.data.timeEndClock <= this.data.timeStartClock) {
            this.setData({ timeErr: '结束时间需晚于开始时间' });
            return;
        }
        var r = {
            start: start,
            end: end,
            startTime: hasClock ? this.data.timeStartClock : '',
            endTime: hasClock ? this.data.timeEndClock : '',
        };
        var text = extract.formatDateRange(r);
        var fields = (this.data.fields || []).map(function (f) {
            if (f.key !== '时间') return f;
            return {
                key: f.key,
                value: text,
                conf: 1,
                source: '日期时间选择器',
                editable: true,
                timeRange: r,
            };
        });
        store.save({ extracted: fields });
        this.setData({
            fields: fields,
            timeSummary: text,
            timeOpen: false,
            timeErr: '',
        });
        wx.showToast({ title: '时间已设置', icon: 'success' });
    },

    /** 清空时间设置 */
    clearTimeRange: function () {
        var fields = (this.data.fields || []).map(function (f) {
            if (f.key !== '时间') return f;
            return { key: f.key, value: '', conf: 0.3, source: '未设置，请手动选择', editable: true };
        });
        store.save({ extracted: fields });
        this.setData({
            fields: fields,
            timeSummary: '未设置，点「展开设置」选起止日期',
            timeOpen: false,
            timeErr: '',
        });
    },

    /* ==================== 交通折叠面板（车票图片 + 手动填写统一入口） ==================== */

    /** 从「交通」字段回填折叠面板摘要与草稿 */
    syncTransportFromFields: function (fields) {
        var list = fields || this.data.fields || [];
        var tf = null;
        list.forEach(function (f) { if (f.key === '交通') tf = f; });
        var value = (tf && tf.value) ? String(tf.value).trim() : '';
        this.setData({
            transportDraft: value,
            transportSummary: value || '未设置，点「展开设置」添加车票或填写交通',
        });
    },

    /** 展开/收起交通折叠面板；展开时同步当前字段值 */
    toggleTransportPanel: function () {
        var open = !this.data.transportOpen;
        if (open) this.syncTransportFromFields();
        this.setData({ transportOpen: open, ticketMsg: '' });
    },

    /** 面板内交通文本输入（草稿，点「应用交通」后写回字段） */
    onTransportInput: function (e) {
        this.setData({ transportDraft: e.detail.value });
    },

    /** 应用交通草稿：写回「交通」字段；手写内容不再包含已有车次时清理旧票据 */
    applyTransport: function () {
        var val = String(this.data.transportDraft || '').trim();
        var tickets = this.data.tickets || [];
        var keepTickets = false;
        tickets.forEach(function (t) {
            if (t.code && val.indexOf(t.code) >= 0) keepTickets = true;
        });
        if (!keepTickets) tickets = [];
        var images = keepTickets ? (this.data.ticketImages || []) : [];
        var fields = (this.data.fields || []).map(function (f) {
            if (f.key !== '交通') return f;
            return {
                key: f.key,
                value: val,
                conf: val ? 1 : 0.3,
                source: val ? '用户手动填写（可添加车票图片识别）' : '未设置，请手动填写或添加车票图片',
                editable: true,
                tickets: tickets,
            };
        });
        store.save({ extracted: fields, tickets: tickets, ticketImages: images });
        this.setData({
            fields: fields,
            tickets: tickets,
            ticketImages: images,
            transportOpen: false,
            ticketEditOpen: false,
            ticketMsg: '',
        });
        this.syncTransportFromFields(fields);
        wx.showToast({ title: val ? '交通已设置' : '交通已清空', icon: 'success' });
    },

    /** 清空交通设置，同时清除票据识别结果，避免隐藏票据继续影响时间轴 */
    clearTransport: function () {
        var fields = (this.data.fields || []).map(function (f) {
            if (f.key !== '交通') return f;
            return { key: f.key, value: '', conf: 0.3, source: '未设置，请手动填写或添加车票图片', editable: true };
        });
        store.save({ extracted: fields, tickets: [], ticketImages: [] });
        this.setData({
            fields: fields,
            tickets: [],
            ticketImages: [],
            transportDraft: '',
            transportSummary: '未设置，点「展开设置」添加车票或填写交通',
            transportOpen: false,
            ticketEditOpen: false,
            ticketEditText: '',
            ticketMsg: '',
        });
    },

    syncCityIndex: function (fields) {
        var self = this;
        var dest = '';
        (fields || []).forEach(function (f) { if (f.key === '地点') dest = f.value; });
        // 抽取字段没有地点时，用登录时保存的"常驻城市"作为默认值（替代自动定位）
        var st = store.getState();
        // 有真实定位时优先用真实城市，避免恢复抽取后回退到常驻城市
        var fallback = this.data.locCity || (st.settings && st.settings.defaultCity) || '';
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

    /** 用户修正字段值；改「地点」时地图中心同步跟随 */
    onFieldInput: function (e) {
        var key = e.currentTarget.dataset.key;
        var val = e.detail.value;
        var oldCity = '';
        (this.data.fields || []).forEach(function (f) { if (f.key === '地点') oldCity = f.value; });
        var fields = this.data.fields.map(function (f) {
            if (f.key === key) { f.value = val; f.conf = 1; f.source = '用户手动修正'; }
            return f;
        });
        this.setData({ fields: fields });
        if (key === '地点') {
            this.syncMapToCity(val, '用户手动修正', val === oldCity);
            this.syncLocationFromFields(fields);
        }
        if (key === '交通') this.syncTransportFromFields(fields);
    },

    /** 生成候选方案（偏好 → 目的地具体门店 → 写入每日时间轴与地图标记） */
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
                // 「距当前位置」基准：设备真实定位（不随手动切换目的地而变）；
                // 未拿到定位时为 null，此时只显示「距城市中心」
                var origin = (self.data.userLocOk && self.data.userLat && self.data.userLon)
                    ? { lat: self.data.userLat, lon: self.data.userLon } : null;
                ctx.origin = origin;
            } catch (err) {
                self.setData({ generating: false, confirmMsg: '生成失败：' + ((err && err.message) || '请重试') });
                return;
            }

            // 先按结构化偏好检索目的地真实景点/美食门店（实时 POI 可选，失败回退内置场所库），再生成方案
            poiApi.search(ctx.destination, ctx.prefData || ctx.preferenceText, origin).then(function (poiResult) {
                ctx.poiResult = poiResult;
                var result = engine.generateCandidates(ctx);
                var list = (poiResult && poiResult.list) || [];
                // 保存抽取字段与候选到本地
                store.save({ extracted: self.data.fields, candidates: result.candidates });
                self.setData({
                    result: result,
                    generating: false,
                    poiList: list,
                    poiSource: poiResult.source || '',
                    poiLive: !!poiResult.live,
                    poiFallbackText: poiResult.fallbackText || '',
                    poiNote: poiResult.note || '',
                    poiKeyword: self.data.prefSummary || ctx.preferenceText || '',
                    mapMarkers: self.makeMarkers(self.data.mapLat, self.data.mapLon, self.data.locLabel || ctx.destination, list),
                });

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
            }).catch(function (err) {
                self.setData({ generating: false, confirmMsg: '生成失败：' + ((err && err.message) || '请重试') });
            });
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
        this.syncLocationFromFields(fresh);
        this.syncTimeFromFields(fresh);
        this.syncTransportFromFields(fresh);
        this.syncPreferenceFromFields(fresh);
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
                            place: it.poi ? (it.poi.name + ' · ' + it.poi.address) : '',
                            affected: !!it.affected, backup: it.buffer || '',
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
