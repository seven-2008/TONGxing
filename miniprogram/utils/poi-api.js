/**
 * 偏好落地 · POI 检索统一入口（离线全国库默认 + 腾讯位置服务实时可选）
 * ============================================================
 * 默认使用 utils/poi-db.js 合并的两层离线场所库：
 *   - utils/poi-nation.js：全国开放地图库（OpenStreetMap 数据派生，386 个城市，6000+ 真实门店与景点）；
 *   - utils/poi-places.js：45 城精选库（含人均、门票、招牌，优先展示）。
 * 零配置、离线可用、全国任意城市均可落到真实门店与景点。
 *
 * 如需升级为实时 POI 检索（可选，需自行申请 Key）：
 *   1. 在腾讯位置服务控制台申请 WebService API Key（https://lbs.qq.com/）
 *   2. 把下方 MAP_KEY 换成自己的 Key
 *   3. 在微信公众平台「开发管理 → 服务器域名 → request合法域名」加入 https://apis.map.qq.com
 *   4. 重新编译；界面徽章会从「真实场所库」变为「实时 POI」
 *
 * 任何网络失败、超时、配额不足都静默回退离线场所库，并通过 source 如实告知用户来源。
 *
 * prefInput 支持两种形式：
 *   - 结构化：{ foods: ['杭帮菜'], spotTypes: ['历史类','其他'], other: '游乐园', otherMode: 'input'|'recommend', picks: [...] }
 *   - 旧版自由文本：'杭帮菜 · 拍照'
 */
var poiDb = require('./poi-db');
var cityProfiles = require('./city-profiles');

/** 腾讯位置服务 WebService Key；留空即走全国离线场所库 */
var MAP_KEY = '';
var REQUEST_TIMEOUT = 8000;

/** 从偏好中提取用于实时检索的关键词与类别 */
function liveTasks(pref) {
    var tasks = [];
    var genericFood = function (kw) { return /^(当地)?(特色)?美食(推荐|必吃)?$|^当地必吃$|^吃的$|^好吃的$|^当地特色$/.test(String(kw || '').trim()); };
    pref.foods.forEach(function (kw) {
        if (!genericFood(kw)) tasks.push({ keyword: kw, kind: 'food' });
    });
    if (pref.foods.some(genericFood)) {
        tasks.push({ keyword: '美食', kind: 'food' });
    }
    pref.spotTypes.forEach(function (t) {
        if (t !== '其他') tasks.push({ keyword: t.replace(/类$/, ''), kind: 'spot' });
    });
    if (pref.spotTypes.indexOf('其他') >= 0) {
        if (pref.otherMode === 'input' && pref.other) tasks.push({ keyword: pref.other, kind: 'spot' });
        else tasks.push({ keyword: '景点', kind: 'spot' });
    }
    return tasks;
}

/** 调用腾讯位置服务地点搜索，返回统一结构的条目数组 */
function requestPlace(keyword, city, kind, center) {
    return new Promise(function (resolve) {
        if (!wx || !wx.request) { resolve([]); return; }
        wx.request({
            url: 'https://apis.map.qq.com/ws/place/v1/search',
            method: 'GET',
            timeout: REQUEST_TIMEOUT,
            data: {
                keyword: keyword,
                boundary: 'region(' + city + ',0)',
                key: MAP_KEY,
                page_size: 4,
                orderby: '_distance',
            },
            success: function (res) {
                var d = res && res.data ? res.data : null;
                if (!d || d.status !== 0 || !Array.isArray(d.data)) { resolve([]); return; }
                var list = d.data.slice(0, 3).map(function (p) {
                    var loc = p.location || {};
                    var lat = Number(loc.lat) || null;
                    var lon = Number(loc.lng) || null;
                    var df = poiDb.distanceFields(lat, lon, center);
                    return {
                        name: p.title || (keyword + '门店'),
                        kind: kind,
                        category: kind === 'food' ? (p.category || keyword) : keyword,
                        address: p.address || (city + '（实时检索结果）'),
                        lat: lat,
                        lon: lon,
                        avgPrice: null,
                        signature: kind === 'food' ? (p.category || '营业状态与价格以门店实时信息为准') : '',
                        highlight: kind === 'spot' ? (p.category || '实时检索结果，营业状态以现场为准') : '',
                        ticket: '',
                        exact: true,
                        matched: keyword,
                        distanceKm: df.distanceKm,
                        distanceFrom: df.distanceFrom,
                        cityDistKm: df.cityDistKm,
                        originDistKm: df.originDistKm,
                        source: '腾讯位置服务·实时 POI',
                        live: true,
                    };
                });
                resolve(list);
            },
            fail: function () { resolve([]); },
        });
    });
}

/** 确保每个分组至少有内容（实时结果缺失时保留内置结果） */
function mergeLive(builtin, liveByKind, pref) {
    var foods = builtin.foods.slice();
    var spots = builtin.spots.slice();
    var liveFoods = liveByKind.food || [];
    var liveSpots = liveByKind.spot || [];
    if (liveFoods.length) {
        foods = foods.filter(function (x) { return x.live; }).concat(liveFoods);
    }
    if (liveSpots.length) {
        spots = spots.filter(function (x) { return x.live; }).concat(liveSpots);
    }
    var foodItems = foods.slice(0, 6);
    var spotItems = spots.slice(0, 6);
    var groups = [];
    if (foodItems.length) {
        groups.push({ key: 'food', title: '美食门店', keyword: pref.foods.join('、') || '实时检索', note: '', items: foodItems });
    }
    if (spotItems.length) {
        var label = pref.spotTypes.map(function (t) { return t === '其他' ? ('其他' + (pref.otherMode === 'recommend' ? '·推荐' : (pref.other ? '·' + pref.other : ''))) : t; }).join('、');
        groups.push({ key: 'spot', title: '景点场所', keyword: label || '实时检索', note: '', items: spotItems });
    }
    var list = [];
    var seen = {};
    foodItems.concat(spotItems).forEach(function (it) {
        var k = it.kind + '|' + it.name;
        if (seen[k]) return;
        seen[k] = true;
        list.push(it);
    });
    return Object.assign({}, builtin, {
        foods: foodItems,
        spots: spotItems,
        list: list,
        groups: groups,
        live: true,
        source: '腾讯位置服务·实时 POI（营业状态以门店实时信息为准）',
        note: '',
    });
}

/**
 * 检索目的地真实场所。
 * @param {string} city 目的地城市
 * @param {object|string} prefInput 结构化偏好或旧版偏好文本
 * @param {object} origin 可选 {lat, lon} 真实定位坐标
 * @returns Promise<{city, covered, foods, spots, recommendedSpots, list, groups, source, live, fallbackText, note}>
 */
function search(city, prefInput, origin) {
    var builtin = poiDb.searchPreference(city, prefInput, origin);
    var pref = poiDb.normalizePref(prefInput);
    var tasks = liveTasks(pref);
    if (!MAP_KEY || !tasks.length || builtin.emptyPref) {
        if (!MAP_KEY && builtin.live === false) builtin.liveEnabled = false;
        return Promise.resolve(builtin);
    }
    if (typeof wx === 'undefined' || !wx.request || !builtin.city) {
        return Promise.resolve(builtin);
    }
    var cc = cityProfiles.coords(builtin.city) || { lat: 30.27, lon: 120.15 };
    var originPt = (origin && Number(origin.lat) && Number(origin.lon))
        ? { lat: Number(origin.lat), lon: Number(origin.lon) } : null;
    var cityCenter = { lat: cc.lat, lon: cc.lon };
    // 主距离基准：定位点在目的地 80km 内用当前位置，否则用城市中心；同时附带两个基准供双距离展示
    var center = (originPt && poiDb.distanceKm(originPt.lat, originPt.lon, cc.lat, cc.lon) <= 80)
        ? { lat: originPt.lat, lon: originPt.lon, from: '当前位置', cityCenter: cityCenter, userOrigin: originPt }
        : { lat: cc.lat, lon: cc.lon, from: '城市中心', cityCenter: cityCenter, userOrigin: originPt };

    var reqs = tasks.slice(0, 4).map(function (t) {
        return requestPlace(t.keyword, builtin.city, t.kind, center).then(function (list) {
            return { kind: t.kind, list: list };
        });
    });
    return Promise.all(reqs).then(function (groups) {
        var liveByKind = {};
        groups.forEach(function (g) {
            liveByKind[g.kind] = (liveByKind[g.kind] || []).concat(g.list);
        });
        if (!(liveByKind.food && liveByKind.food.length) && !(liveByKind.spot && liveByKind.spot.length)) {
            return builtin;
        }
        return mergeLive(builtin, liveByKind, pref);
    }).catch(function () { return builtin; });
}

module.exports = {
    search,
    isLiveEnabled: function () { return !!MAP_KEY; },
};
