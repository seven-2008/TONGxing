/**
 * 偏好落地 · POI 检索统一入口（实时可选 + 内置兜底）
 * ============================================================
 * 默认使用 utils/poi-db.js 的内置真实门店库，零配置、离线可用、立即可运行。
 * 如需升级为实时 POI 检索：
 *   1. 在腾讯位置服务控制台申请 WebService API Key（https://lbs.qq.com/）
 *   2. 把下方 MAP_KEY 换成自己的 Key
 *   3. 在微信公众平台「开发管理 → 服务器域名 → request合法域名」加入 https://apis.map.qq.com
 *   4. 重新编译；界面徽章会从「内置门店库·参考」变为「实时 POI」
 *
 * 任何网络失败、超时、配额不足都静默回退内置库，并通过 source 如实告知用户来源。
 *
 * 依赖：utils/poi-db.js（内置库与距离计算）、utils/city-profiles.js。
 */
var poiDb = require('./poi-db');
var cityProfiles = require('./city-profiles');

/** 腾讯位置服务 WebService Key；留空即走内置门店库 */
var MAP_KEY = '';
var REQUEST_TIMEOUT = 8000;

/** 从偏好文本里挑出最适合做 POI 检索的关键词 */
function pickKeyword(text) {
    var tokens = String(text || '').split(/\s*[·,，、/；;]\s*/).filter(Boolean);
    // 优先选含具体菜系/品类的词，其次用第一个词
    for (var i = 0; i < tokens.length; i += 1) {
        if (/(菜|小吃|火锅|面|馆|茶|店|肉|粽|鸭|鱼)/.test(tokens[i])) return tokens[i];
    }
    return tokens[0] || '';
}

/**
 * 检索目的地具体门店/场所。
 * @param {string} city 目的地城市
 * @param {string} preferenceText 偏好文本
 * @param {object} origin 可选 {lat, lon} 真实定位坐标
 * @returns Promise<{list, source, live, fallbackText}>
 */
function search(city, preferenceText, origin) {
    var normalizedCity = cityProfiles.normalizeCity(city || '');
    var keyword = pickKeyword(preferenceText);
    var fallback = function (reason) {
        var r = poiDb.searchPois(normalizedCity, preferenceText, origin);
        if (reason) r.fallbackReason = reason;
        return r;
    };

    if (!MAP_KEY || !keyword || !normalizedCity) {
        return Promise.resolve(fallback(''));
    }
    if (!wx || !wx.request) {
        return Promise.resolve(fallback('当前环境不支持网络检索'));
    }

    return new Promise(function (resolve) {
        wx.request({
            url: 'https://apis.map.qq.com/ws/place/v1/search',
            method: 'GET',
            timeout: REQUEST_TIMEOUT,
            data: {
                keyword: keyword,
                boundary: 'region(' + normalizedCity + ',0)',
                key: MAP_KEY,
                page_size: 5,
                orderby: '_distance',
            },
            success: function (res) {
                var d = res && res.data ? res.data : null;
                if (!d || d.status !== 0 || !Array.isArray(d.data) || d.data.length === 0) {
                    resolve(fallback('实时检索无结果，已回退内置门店库'));
                    return;
                }
                var cc = cityProfiles.coords(normalizedCity) || { lat: 30.27, lon: 120.15 };
                var center = (origin && origin.lat && origin.lon &&
                    poiDb.distanceKm(origin.lat, origin.lon, cc.lat, cc.lon) <= 80) ? origin : cc;
                var list = d.data.slice(0, 4).map(function (p) {
                    var loc = p.location || {};
                    return {
                        name: p.title || '本地门店',
                        category: p.category || keyword,
                        address: p.address || (normalizedCity + '（实时检索结果）'),
                        lat: Number(loc.lat || 0),
                        lon: Number(loc.lng || 0),
                        avgPrice: null,                       // 腾讯 place/v1 不返回人均，不编造
                        signature: p.category || '营业状态与价格以门店实时信息为准',
                        distanceKm: poiDb.distanceKm(center.lat, center.lon, Number(loc.lat), Number(loc.lng)),
                        source: '腾讯位置服务·实时 POI',
                        live: true,
                        exact: true,
                    };
                });
                resolve({
                    list: list,
                    source: '腾讯位置服务·实时 POI（营业状态以门店实时信息为准）',
                    live: true,
                    fallbackText: '',
                });
            },
            fail: function () {
                resolve(fallback('实时检索不可用，已回退内置门店库'));
            },
        });
    });
}

module.exports = {
    search,
    pickKeyword,
    isLiveEnabled: function () { return !!MAP_KEY; },
};
