/**
 * 城市画像库（数据接入层 + 城市分析支撑）
 * ============================================================
 * 对应《同行软件设计方案》五、次要功能设计 / 七、数据结构 CityProfile。
 * 画像字段：city、lat、lon、weather、quotes、timeWindows、roadRisks、updatedAt。
 *
 * 数据来源边界（界面需逐项标注，真实能力与演示边界）：
 *   - 城市坐标：内置（用于地名匹配与天气查询参数）。
 *   - 天气：由调用方注入（可来自公开接口缓存或离线示例）；本模块只做结构化与活动建议。
 *   - 参考报价：内置报价库，标注「参考价」，不是实时成交价；外币按汇率快照折算人民币。
 *   - 户外适宜度：由天气与活动类型按简化规则推导。
 *
 * 依赖：无（纯数据与规则）。
 */

var chinaRegions = require('./china-regions');

// 内置城市坐标（用于天气查询与地理匹配）
var CITIES = {
    '杭州': { lat: 30.27, lon: 120.15, aliases: ['hangzhou', '杭州'] },
    '成都': { lat: 30.57, lon: 104.07, aliases: ['chengdu', '成都'] },
    '厦门': { lat: 24.48, lon: 118.09, aliases: ['xiamen', '厦门'] },
    '苏州': { lat: 31.30, lon: 120.58, aliases: ['suzhou', '苏州'] },
    '南京': { lat: 32.06, lon: 118.80, aliases: ['nanjing', '南京'] },
    '莫干山': { lat: 30.60, lon: 119.90, aliases: ['moganshan', '莫干山'] },
    '上海': { lat: 31.23, lon: 121.47, aliases: ['shanghai', '上海'] },
    '北京': { lat: 39.90, lon: 116.41, aliases: ['beijing', '北京'] },
};

/**
 * 内置参考报价库（13 条，示例参考价，标注来源与币种）。
 * 字段：city, category(门票/车票/住宿/包车), name, amount, currency, unit, source。
 */
var QUOTES = [
    { city: '杭州', category: '门票', name: '灵隐寺飞来峰', amount: 45, currency: 'CNY', unit: '人', source: '内置报价库·参考价' },
    { city: '杭州', category: '门票', name: '京杭大运河游船', amount: 60, currency: 'CNY', unit: '人', source: '内置报价库·参考价' },
    { city: '杭州', category: '住宿', name: '湖滨商圈快捷酒店', amount: 320, currency: 'CNY', unit: '间/晚', source: '内置报价库·参考价' },
    { city: '杭州', category: '餐饮', name: '楼外楼人均', amount: 120, currency: 'CNY', unit: '人', source: '内置报价库·参考价' },
    { city: '杭州', category: '包车', name: '市区半日包车', amount: 280, currency: 'CNY', unit: '车', source: '内置报价库·参考价' },
    { city: '成都', category: '门票', name: '大熊猫繁育基地', amount: 55, currency: 'CNY', unit: '人', source: '内置报价库·参考价' },
    { city: '成都', category: '餐饮', name: '微辣火锅人均', amount: 110, currency: 'CNY', unit: '人', source: '内置报价库·参考价' },
    { city: '成都', category: '住宿', name: '春熙路商圈酒店', amount: 280, currency: 'CNY', unit: '间/晚', source: '内置报价库·参考价' },
    { city: '厦门', category: '门票', name: '鼓浪屿船票', amount: 35, currency: 'CNY', unit: '人', source: '内置报价库·参考价' },
    { city: '厦门', category: '住宿', name: '曾厝垵民宿', amount: 260, currency: 'CNY', unit: '间/晚', source: '内置报价库·参考价' },
    { city: '苏州', category: '门票', name: '拙政园', amount: 80, currency: 'CNY', unit: '人', source: '内置报价库·参考价' },
    { city: '南京', category: '门票', name: '南京博物院', amount: 0, currency: 'CNY', unit: '人', source: '内置报价库·参考价·免费预约' },
    { city: '莫干山', category: '住宿', name: '山间民宿', amount: 680, currency: 'CNY', unit: '间/晚', source: '内置报价库·参考价' },
];

// 汇率快照（示例，标注为快照，非实时；调用方可注入最新汇率覆盖）
var FX_SNAPSHOT = { 'CNY': 1, 'USD': 7.15, 'EUR': 7.78, 'JPY': 0.048 };

/** 城市名归一：命中内置城市返回标准名，否则返回原字符串（兼容「杭州市」等带后缀写法） */
function normalizeCity(name) {
    var key = String(name || '').trim();
    if (CITIES[key]) return key;
    var lower = key.toLowerCase();
    var found = '';
    Object.keys(CITIES).forEach(function (c) {
        if (CITIES[c].aliases.some(function (a) { return a.toLowerCase() === lower; })) found = c;
    });
    // 「杭州市」「苏州市」等带行政区后缀写法：去后缀后再匹配内置城市
    if (!found) {
        var short = chinaRegions.shortName(key);
        if (CITIES[short]) found = short;
    }
    return found || key;
}

/** 已知城市列表（供选择器） */
function listCities() {
    return Object.keys(CITIES);
}

/**
 * 取某城市的坐标；内置城市优先，其次回退全国省市表（省级/城市中心参考坐标），未知返回 null。
 * 返回 { city, lat, lon, province?, coordSource? }。
 */
function coords(city) {
    var c = normalizeCity(city);
    var row = CITIES[c];
    if (row) return { city: c, lat: row.lat, lon: row.lon };
    var hit = chinaRegions.locate(city);
    if (hit) {
        return {
            city: hit.city.name,
            lat: hit.lat,
            lon: hit.lon,
            province: hit.province.name,
            coordSource: hit.coordSource,
        };
    }
    return null;
}

/**
 * 构造城市画像。
 * @param {string} city 城市名
 * @param {object} weatherIn 天气数据 { date: {icon,label,temp,rain,tip,source} }（可选，来自缓存或调用方）
 * @param {object} opts { fx: 汇率覆盖, timeWindows: 成员空闲, roadRisks: 路况记录 }
 */
function buildProfile(city, weatherIn, opts) {
    var o = opts || {};
    var name = normalizeCity(city);
    var c = coords(name);
    var fx = Object.assign({}, FX_SNAPSHOT, o.fx || {});
    var quotes = (QUOTES || []).filter(function (q) { return q.city === name; }).map(function (q) {
        return Object.assign({}, q, { cny: Math.round(q.amount * (fx[q.currency] || 1) * 100) / 100 });
    });
    // 标记每个类别的最低价
    var minByCat = {};
    quotes.forEach(function (q) {
        if (minByCat[q.category] === undefined || q.cny < minByCat[q.category]) minByCat[q.category] = q.cny;
    });
    quotes.forEach(function (q) { q.isLowest = q.cny === minByCat[q.category]; });

    var weather = weatherIn || {};
    return {
        city: name,
        lat: c ? c.lat : null,
        lon: c ? c.lon : null,
        weather: weather,
        quotes: quotes,
        timeWindows: o.timeWindows || {},
        roadRisks: o.roadRisks || [],
        fx: fx,
        outdoorSuitability: outdoorSuitability(weather),
        updatedAt: new Date().toISOString(),
        _source: {
            coords: '内置城市坐标',
            weather: '调用方注入 / 缓存，界面需标注来源',
            quotes: '内置报价库·参考价（非实时成交价）',
            fx: '汇率快照（可被最新汇率覆盖）',
        },
    };
}

/**
 * 户外适宜度：由天气推导（简化规则，可解释）。
 * rain>=0.6 或 强降雨/雷暴 → 不适宜户外；低温(<5) → 谨慎；否则适宜。
 */
function outdoorSuitability(weather) {
    var days = Object.keys(weather || {}).map(function (d) { return weather[d]; });
    if (!days.length) return { level: 'unknown', text: '天气待同步', needIndoorBackup: false };
    var bad = days.filter(function (w) {
        var rain = Number(w.rain) || 0;
        var label = String(w.label || '');
        return rain >= 0.6 || /暴雨|雷暴|大雨/.test(label);
    });
    if (bad.length) return { level: 'low', text: bad.length + ' 天不适宜户外，需室内备选', needIndoorBackup: true };
    var cold = days.filter(function (w) {
        var t = String(w.temp || '');
        var m = t.match(/-?\d+/);
        return m && Number(m[0]) < 5;
    });
    if (cold.length) return { level: 'mid', text: '气温偏低，户外观景注意保暖', needIndoorBackup: false };
    return { level: 'high', text: '天气适宜户外活动', needIndoorBackup: false };
}

/**
 * 城市对比：对多个城市画像按维度组织成表。
 * 维度：天气适宜度 / 交通参考价 / 住宿参考价 / 共同空闲匹配 / 路况风险 / 推荐玩法。
 */
function compareCities(profiles) {
    return (profiles || []).map(function (p) {
        var transport = (p.quotes || []).filter(function (q) { return q.category === '车票' || q.category === '包车'; });
        var stay = (p.quotes || []).filter(function (q) { return q.category === '住宿'; });
        var min = function (arr) {
            if (!arr.length) return '--';
            return Math.min.apply(null, arr.map(function (q) { return q.cny; }));
        };
        var risks = p.roadRisks || [];
        return {
            city: p.city,
            weather: p.outdoorSuitability ? p.outdoorSuitability.text : '--',
            transportLowest: min(transport),
            stayLowest: min(stay),
            freeMatch: p.timeWindows && Object.keys(p.timeWindows).length ? '已录入' : '未录入',
            roadRisk: risks.length ? (risks.length >= 2 ? '较高' : '中') : '低',
            riskCount: risks.length,
        };
    });
}

module.exports = {
    listCities,
    normalizeCity,
    coords,
    buildProfile,
    outdoorSuitability,
    compareCities,
    QUOTES,
    FX_SNAPSHOT,
};
