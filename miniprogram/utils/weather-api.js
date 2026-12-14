/**
 * 实时定位与天气工具（定位能力层）
 * ============================================================
 * 为「城市分析页」提供：
 *   1) 定位权限检查与申请（wx.getSetting / wx.authorize / wx.openSetting）
 *   2) 获取当前经纬度（wx.getLocation）
 *   3) 反向地理编码：经纬度 → 城市名（优先开放接口，失败回退内置坐标最近匹配）
 *   4) 实时天气：Open-Meteo 公开 API（无需密钥）→ 城市画像可直接消费的天气对象
 *
 * 设计原则（与项目一致）：
 *   - 零外部依赖，仅用 wx 基础能力与 wx.request。
 *   - 所有网络调用带超时与 try/catch，失败不抛出中断，交由调用方展示回退。
 *   - 数据标注来源：实时 / 缓存 / 内置匹配，界面需如实展示，不冒充实时。
 *   - ES5 写法（var / function / module.exports），与 city-profiles.js 等保持一致。
 *
 * 依赖：city-profiles.js（内置城市坐标，用于反向地理编码回退）。
 */

var cityProfiles = require('./city-profiles');

// Open-Meteo 公开接口（免费、无需 key）；小程序需在后台配置 request 合法域名 api.open-meteo.com
var WEATHER_ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
var REVERSE_ENDPOINT = 'https://api.bigdatacloud.net/data/reverse-geocode-client';
var REQUEST_TIMEOUT = 8000; // ms

/**
 * WGS84 两点球面距离（km），用于内置城市最近匹配。
 */
function distanceKm(lat1, lon1, lat2, lon2) {
    var r = Math.PI / 180;
    var a = Math.sin((lat2 - lat1) * r / 2) * Math.sin((lat2 - lat1) * r / 2)
        + Math.cos(lat1 * r) * Math.cos(lat2 * r)
        * Math.sin((lon2 - lon1) * r / 2) * Math.sin((lon2 - lon1) * r / 2);
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * 内置城市最近匹配：从 city-profiles.CITIES 找坐标最近的城市。
 * 用于反向地理编码接口不可用时的离线回退（如域名未配置、断网）。
 * @returns { city, distanceKm, label }
 */
function nearestCity(lat, lon) {
    var names = cityProfiles.listCities();
    var best = null;
    names.forEach(function (name) {
        var c = cityProfiles.coords(name);
        if (!c) return;
        var d = distanceKm(lat, lon, c.lat, c.lon);
        if (!best || d < best.distanceKm) best = { city: name, distanceKm: d, lat: c.lat, lon: c.lon };
    });
    if (!best) return null;
    best.label = best.distanceKm <= 80
        ? best.city
        : '近' + best.city + '（约 ' + Math.round(best.distanceKm) + ' km）';
    return best;
}

/**
 * 查询定位授权状态（不弹窗）。
 * @returns {Promise<'authorized'|'denied'|'undetermined'>}
 */
function getLocationAuth() {
    return new Promise(function (resolve) {
        if (!wx.getSetting) { resolve('undetermined'); return; }
        wx.getSetting({
            success: function (res) {
                var s = res.authSetting && res.authSetting['scope.userLocation'];
                if (s === true) resolve('authorized');
                else if (s === false) resolve('denied');
                else resolve('undetermined');
            },
            fail: function () { resolve('undetermined'); },
        });
    });
}

/**
 * 判断错误是否为用户明确拒绝（权限被关）。
 */
function isDeniedError(err) {
    if (!err) return false;
    var msg = String(err.errMsg || err.message || '');
    return /deny|denied|refuse|reject|auth设置|userLocation/i.test(msg);
}

/**
 * 获取当前经纬度（先查授权状态，未决定时由 wx.getLocation 触发系统弹窗）。
 * @returns {Promise<{lat,lon,accuracy,source}>} 拒绝时 reject({code:'DENIED'|'UNSUPPORTED'|'FAILED', message})
 */
function getLocation() {
    return new Promise(function (resolve, reject) {
        if (!wx.getLocation) { reject({ code: 'UNSUPPORTED', message: '当前微信版本不支持定位' }); return; }
        getLocationAuth().then(function (auth) {
            if (auth === 'denied') {
                reject({ code: 'DENIED', message: '定位权限已被拒绝，请在设置中开启' });
                return;
            }
            wx.getLocation({
                type: 'gcj02', // 国内坐标系，与腾讯/高德地图一致
                isHighAccuracy: false,
                success: function (res) {
                    resolve({
                        lat: res.latitude,
                        lon: res.longitude,
                        accuracy: res.accuracy || 0,
                        source: '实时定位',
                    });
                },
                fail: function (err) {
                    if (isDeniedError(err)) reject({ code: 'DENIED', message: '定位权限被拒绝，请在设置中开启' });
                    else reject({ code: 'FAILED', message: '定位失败，请检查系统位置服务' });
                },
            });
        });
    });
}

/**
 * 打开微信设置页，引导用户重新授权定位。
 */
function openLocationSetting() {
    return new Promise(function (resolve) {
        if (!wx.openSetting) { resolve(false); return; }
        wx.openSetting({
            success: function (res) {
                resolve(!!(res.authSetting && res.authSetting['scope.userLocation']));
            },
            fail: function () { resolve(false); },
        });
    });
}

/**
 * 封装 wx.request，统一超时与 JSON 解析。
 */
function requestJson(url) {
    return new Promise(function (resolve, reject) {
        var done = false;
        var timer = setTimeout(function () {
            if (done) return;
            done = true;
            reject({ code: 'TIMEOUT', message: '请求超时' });
        }, REQUEST_TIMEOUT);
        wx.request({
            url: url,
            method: 'GET',
            dataType: 'json',
            success: function (res) {
                if (done) return;
                done = true;
                clearTimeout(timer);
                if (res.statusCode >= 200 && res.statusCode < 300 && res.data && typeof res.data === 'object') {
                    resolve(res.data);
                } else {
                    reject({ code: 'HTTP', message: 'HTTP ' + res.statusCode });
                }
            },
            fail: function (err) {
                if (done) return;
                done = true;
                clearTimeout(timer);
                reject({ code: 'NETWORK', message: (err && err.errMsg) || '网络请求失败（检查合法域名）' });
            },
        });
    });
}

/**
 * 反向地理编码：经纬度 → 城市名。
 * 优先公开接口；失败回退内置坐标最近匹配。始终 resolve，不 reject。
 * @returns {Promise<{city,label,source,live}>}
 */
function reverseGeocode(lat, lon) {
    var fallback = function () {
        var n = nearestCity(lat, lon);
        return {
            city: n ? n.city : '',
            label: n ? n.label : (lat.toFixed(3) + ', ' + lon.toFixed(3)),
            source: '内置坐标匹配（离线回退）',
            live: false,
        };
    };
    var url = REVERSE_ENDPOINT
        + '?latitude=' + lat + '&longitude=' + lon + '&localityLanguage=zh';
    return requestJson(url).then(function (j) {
        var city = String(j.city || j.locality || j.principalSubdivision || '').replace(/[市地区]$/, '');
        if (!city) return fallback();
        var label = [j.principalSubdivision, j.city, j.locality].filter(Boolean).join(' · ') || city;
        return { city: cityProfiles.normalizeCity(city), label: label, source: '反向地理编码接口', live: true };
    }).catch(fallback);
}

/**
 * WMO 天气码 → 中文描述与图标（与网页版 weatherFromCode 一致的口径）。
 */
function weatherFromCode(code) {
    code = Number(code);
    if (code === 0) return { label: '晴', icon: '☀' };
    if (code >= 1 && code <= 3) return { label: '多云', icon: '☁' };
    if (code >= 45 && code <= 48) return { label: '雾', icon: '🌫' };
    if (code >= 51 && code <= 57) return { label: '毛毛雨', icon: '🌦' };
    if (code >= 61 && code <= 67) return { label: '小雨', icon: '🌧' };
    if (code >= 71 && code <= 77) return { label: '雪', icon: '❄' };
    if (code >= 80 && code <= 82) return { label: '阵雨', icon: '🌦' };
    if (code >= 85 && code <= 86) return { label: '阵雪', icon: '❄' };
    if (code >= 95 && code <= 99) return { label: '雷阵雨', icon: '⛈' };
    return { label: '天气待定', icon: '☁' };
}

/**
 * 拉取实时天气并转换为 city-profiles.buildProfile 可直接消费的天气对象。
 * @param {number} lat 纬度
 * @param {number} lon 经度
 * @returns {Promise<{data, source, live}>} 失败时 reject({code,message})
 */
function fetchWeather(lat, lon) {
    var url = WEATHER_ENDPOINT
        + '?latitude=' + lat + '&longitude=' + lon
        + '&current=temperature_2m,weather_code,relative_humidity_2m,wind_speed_10m'
        + '&daily=weather_code,precipitation_probability_max,temperature_2m_max,temperature_2m_min'
        + '&forecast_days=3&timezone=auto';
    return requestJson(url).then(function (j) {
        var cur = j.current || {};
        var daily = j.daily || {};
        var times = daily.time || [];
        var codes = daily.weather_code || [];
        var pops = daily.precipitation_probability_max || [];
        var tmax = daily.temperature_2m_max || [];
        var tmin = daily.temperature_2m_min || [];
        var data = {};
        times.slice(0, 3).forEach(function (date, i) {
            var w = weatherFromCode(codes[i]);
            var lo = tmin[i], hi = tmax[i];
            var temp = (typeof lo === 'number' && typeof hi === 'number')
                ? Math.round(lo) + '~' + Math.round(hi) + '°C'
                : (typeof cur.temperature_2m === 'number' ? Math.round(cur.temperature_2m) + '°C' : '--');
            var rain = typeof pops[i] === 'number' ? pops[i] / 100 : 0;
            data[date] = {
                icon: w.icon,
                label: w.label,
                temp: temp,
                rain: rain,
                tip: rain >= 0.6 ? '降雨概率高，建议室内备选' : (w.label === '晴' || w.label === '多云' ? '天气适宜出行' : '留意天气变化'),
                source: 'Open-Meteo 实时天气',
            };
        });
        if (!Object.keys(data).length) throw { code: 'EMPTY', message: '天气数据为空' };
        return {
            data: data,
            current: {
                temp: Math.round(cur.temperature_2m),
                humidity: cur.relative_humidity_2m,
                wind: cur.wind_speed_10m,
            },
            source: 'Open-Meteo 实时天气',
            live: true,
            fetchedAt: Date.now(),
        };
    });
}

module.exports = {
    getLocationAuth: getLocationAuth,
    getLocation: getLocation,
    openLocationSetting: openLocationSetting,
    isDeniedError: isDeniedError,
    reverseGeocode: reverseGeocode,
    nearestCity: nearestCity,
    fetchWeather: fetchWeather,
    weatherFromCode: weatherFromCode,
    distanceKm: distanceKm,
};
