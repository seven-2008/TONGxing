/**
 * 偏好落地 · 真实景点与美食门店检索（离线可用，无 Key）
 * ============================================================
 * 输入：用户偏好（结构化 prefData 或旧版自由文本）+ 目的地城市 + 可选定位点
 * 输出：按「美食门店 / 景点场所」分组的具体场所，每条含名称、类别、地址、
 *       参考坐标、人均/门票参考（精选库）、距离与来源。
 *       距离字段同时给出两组：
 *         - cityDistKm：到目的地城市中心的直线距离（始终计算，供排序与「距城市中心」展示）；
 *         - originDistKm：到用户真实现位的直线距离（传入 origin 时计算，供「距当前位置」展示）；
 *         - distanceKm / distanceFrom：主距离（定位点在目的地 80km 内用当前位置，否则用城市中心），
 *           用于排序与旧版展示兼容。
 *
 * 数据来源（两层合并，精选优先）：
 *   1. utils/poi-places.js：45 个城市的精选场所库（232 景点 + 188 门店/街区，含人均、门票、招牌）。
 *   2. utils/poi-nation.js：全国开放地图场所库（OpenStreetMap 开放数据派生，覆盖 386 个城市，
 *      约 5,600 家餐饮门店 + 6,500 个景点场所），让全国任意城市都能落到真实门店与景点。
 *
 * 设计要点：
 *   1. 美食偏好逐项匹配当地门店/美食街；未指定具体菜系时优先独立门店（非连锁）。
 *   2. 景点类型按「历史类 / 人文类 / 自然景观 / 其他」筛选；「其他」支持自定义关键词或「推荐」。
 *   3. 匹配不到时给出当地同类推荐并明确标注「同类推荐」，不编造不存在的店名。
 *   4. 地图选点（wx.chooseLocation 返回的真实地点）优先直接展示。
 *   5. 本市开放地图没有餐饮门店时，才借用 150 公里内最近城市门店并如实标注来源城市。
 *
 * 数据边界：名称、地址、坐标为公开参考信息；精选库的人均/门票为参考值；营业状态以现场为准。
 * 依赖：utils/poi-places.js、utils/poi-nation.js、utils/city-profiles.js。
 */
var places = require('./poi-places');
var nation = require('./poi-nation');
var cityProfiles = require('./city-profiles');

/** 美食类同义扩展：把用户口语词映射到场所名称/招牌/类别中的常见词 */
var FOOD_SYNONYMS = {
    '小龙虾': ['小龙虾', '龙虾', '口味虾', '油爆虾'],
    '烧烤': ['烧烤', '烤', '串'],
    '烤肉': ['烤肉', '烧烤', '烤'],
    '火锅': ['火锅', '涮', '锅底'],
    '小吃': ['小吃', '美食街', '夜市', '市场'],
    '海鲜': ['海鲜', '蟹', '虾', '贝', '蚝', '鱼'],
    '咖啡': ['咖啡', 'cafe', 'CAFE'],
    '甜品': ['甜品', '冰', '糕', '糖水', '蛋挞', '麻糬', '冰棍'],
    '面': ['面', '粉'],
    '粉': ['粉', '米线', '米粉'],
    '米粉': ['米粉', '米线', '粉'],
    '螺蛳粉': ['螺蛳粉', '螺丝粉', '螺粉'],
    '牛肉面': ['牛肉面', '牛肉麵', '拉面', '兰州'],
    '麻辣烫': ['麻辣烫', '冒菜', '串串'],
    '早餐': ['早点', '早餐', '包子', '汤包', '粉', '面', '烧麦'],
    '夜宵': ['夜市', '夜宵', '烧烤', '龙虾', '排档'],
    '茶': ['茶', '茶楼', '茶馆', '茶点'],
    '早茶': ['早茶', '茶楼', '茶点', '点心', '茶餐厅'],
    '川菜': ['川菜', '火锅', '麻婆', '水煮'],
    '粤菜': ['粤菜', '早茶', '茶点', '烧鹅', '肠粉', '点心'],
    '杭帮菜': ['杭帮菜', '西湖醋鱼', '东坡肉', '龙井虾仁', '片儿川'],
    '藏餐': ['藏餐', '藏', '牦牛'],
    '羊肉': ['羊肉', '羊', '手抓'],
};

/** 景点「其他」自定义关键词的同义扩展 */
var SPOT_SYNONYMS = {
    '游乐园': ['乐园', '游乐', '过山车'],
    '主题乐园': ['乐园', '主题乐园', '游乐'],
    '动物园': ['动物', '熊猫', '虎', '海洋'],
    '博物馆': ['博物馆', '博物院', '纪念馆', '陈列'],
    '古镇': ['古镇', '古城', '老街'],
    '夜景': ['夜景', '夜游', '灯光', '观景', '俯瞰'],
    '海边': ['海滩', '海滨', '岛', '湾', '沙滩'],
    '山': ['山', '峰', '岭', '雪山'],
    '湖': ['湖', '潭', '池', '湿地'],
    '寺': ['寺', '庙', '祠', '宫'],
    '公园': ['公园', '湿地', '植物园', '森林'],
    '亲子': ['亲子', '乐园', '动物', '海洋', '科技'],
    '拍照': ['拍照', '夜景', '观景', '建筑', '俯瞰'],
};

/** 两点间球面距离（公里） */
function distanceKm(lat1, lon1, lat2, lon2) {
    if (lat1 === undefined || lon1 === undefined || lat2 === undefined || lon2 === undefined) return 0;
    if (lat1 === null || lon1 === null || lat2 === null || lon2 === null) return 0;
    var rad = function (d) { return d * Math.PI / 180; };
    var R = 6371;
    var dLat = rad(lat2 - lat1);
    var dLon = rad(lon2 - lon1);
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

/** 数组去重（保持顺序） */
function uniq(arr) {
    var out = [];
    (arr || []).forEach(function (x) { if (x && out.indexOf(x) === -1) out.push(x); });
    return out;
}

/** 清洗字符串数组：去空、去重、限制数量 */
function cleanList(list, max) {
    var out = uniq((list || []).map(function (x) { return String(x || '').trim(); }).filter(Boolean));
    return max ? out.slice(0, max) : out;
}

/** 把自由文本按常见分隔符拆成偏好词 */
function splitTokens(text) {
    return cleanList(String(text || '').split(/[\s·,，、;；/|]+/), 12);
}

/**
 * 归一偏好输入：
 *   - 结构化 prefData（来自偏好折叠面板）
 *   - 旧版自由文本（如「美食 · 拍照」或「杭帮菜」）
 * 返回 { foods, spotTypes, other, otherMode, picks, extras, legacy }
 */
function normalizePref(prefInput) {
    var p = prefInput;
    if (p && typeof p === 'object') {
        var types = cleanList(p.spotTypes).filter(function (t) { return places.SPOT_TYPES.indexOf(t) >= 0; });
        return {
            foods: cleanList(p.foods, 8),
            spotTypes: uniq(types),
            other: String(p.other || '').trim(),
            otherMode: p.otherMode === 'recommend' ? 'recommend' : (p.otherMode === 'input' ? 'input' : ''),
            picks: Array.isArray(p.picks) ? p.picks.filter(function (x) { return x && x.name; }) : [],
            extras: cleanList(p.extras, 8),
            legacy: '',
        };
    }
    var tokens = splitTokens(prefInput);
    var foods = [];
    var spotTypes = [];
    var extras = [];
    var legacyMode = '';
    tokens.forEach(function (t) {
        if (places.SPOT_TYPES.indexOf(t) >= 0) { spotTypes.push(t); return; }
        // 自由文本里的「当地景点推荐 / 景点推荐 / 景点」等价于：其他·推荐
        if (/^(当地)?(热门|人气|必去)?(景点|景区)(推荐|必去)?$|^景点推荐$|^当地景点推荐$/.test(t)) {
            if (spotTypes.indexOf('其他') < 0) spotTypes.push('其他');
            legacyMode = 'recommend';
            return;
        }
        if (/^(人文历史|历史|人文)$/.test(t)) { spotTypes.push('人文类'); return; }
        if (/^(自然|自然风光|山水)$/.test(t)) { spotTypes.push('自然景观'); return; }
        if (isGenericFood(t)) { foods.push('当地美食'); return; }
        if (/^(拍照|亲子|放松慢游|户外徒步|早起避峰)$/.test(t)) { extras.push(t); return; }
        foods.push(t);   // 其余词（如「杭帮菜」「火锅」）按美食关键词检索
    });
    return {
        foods: cleanList(foods, 8),
        spotTypes: uniq(spotTypes),
        other: '',
        otherMode: legacyMode,
        picks: [],
        extras: cleanList(extras, 8),
        legacy: String(prefInput || ''),
    };
}

/** 该偏好是否完全为空 */
function isEmptyPref(pref) {
    return !pref.foods.length && !pref.spotTypes.length && !pref.picks.length;
}

/** 泛化美食词（不针对某个菜系，只表示「想吃当地美食」） */
function isGenericFood(kw) {
    return /^(当地)?(特色)?美食(推荐|必吃)?$|^美食推荐$|^当地美食推荐$|^当地必吃$|^吃的$|^好吃的$|^餐厅$|^当地特色$|^特色小吃$/.test(String(kw || '').trim());
}

/**
 * 解析城市并合并两层场所数据（精选库优先，开放地图库补充）：
 *   - 45 城精选库：含人均、门票、招牌、亮点；
 *   - 全国开放地图库：覆盖 386 城，补充更多门店与景点。
 * @returns {{city:string, data:null|{city:string, foods:Array, spots:Array, curated:boolean, open:boolean}}}
 */
function resolveCity(city) {
    var raw = String(city || '').trim();
    if (!raw) return { city: '', data: null };
    var norm = cityProfiles.normalizeCity(raw);
    var curated = places.getCity(raw) || places.getCity(norm);
    var open = nation.getCity(raw) || nation.getCity(norm);
    if (!curated && !open) return { city: norm || raw, data: null };
    var cityName = curated ? curated.city : open.city;
    var foods = [];
    var spots = [];
    var seenF = {};
    var seenS = {};
    var nameKey = function (n) {
        return String(n || '').replace(/[\s（）()·・\-—]/g, '').replace(/店$/, '');
    };
    if (curated) {
        curated.foods.forEach(function (p) {
            var k = nameKey(p.name);
            if (seenF[k]) return;
            seenF[k] = true;
            foods.push(p);
        });
        curated.spots.forEach(function (p) {
            var k = nameKey(p.name);
            if (seenS[k]) return;
            seenS[k] = true;
            spots.push(p);
        });
    }
    if (open) {
        open.foods.forEach(function (p) {
            var k = nameKey(p.name);
            if (seenF[k]) return;
            seenF[k] = true;
            foods.push(p);
        });
        open.spots.forEach(function (p) {
            var k = nameKey(p.name);
            if (seenS[k]) return;
            seenS[k] = true;
            spots.push(p);
        });
    }
    return { city: cityName, data: { city: cityName, foods: foods, spots: spots, curated: !!curated, open: !!open } };
}

/**
 * 本市开放地图没有餐饮门店时，找 100 公里内最近有门店的城市借用数据。
 * @returns {null|{name:string, dist:number, foods:Array}}
 */
function neighborFoods(cityName) {
    var cc = cityProfiles.coords(cityName);
    if (!cc) return null;
    var keys = nation.listCities();
    var best = null;
    var bestD = 9999;
    keys.forEach(function (n) {
        if (n === cityName) return;
        var c2 = cityProfiles.coords(n);
        if (!c2 || !c2.lat || !c2.lon) return;
        var d = distanceKm(cc.lat, cc.lon, c2.lat, c2.lon);
        if (d >= bestD || d > 150) return;
        var row = nation.DATA[n];
        if (!row || !row[1] || !row[1].length) return;
        var g = nation.getCity(n);
        if (!g || !g.foods.length) return;
        bestD = d;
        best = { name: n, dist: d, foods: g.foods };
    });
    return best;
}

/**
 * 计算距离基准对象：
 *   - 主距离基准（center，用于排序）：定位点在目的地 80km 内用定位点，否则用城市中心；
 *   - 同时保留 cityCenter（目的地城市中心）与 userOrigin（用户真实定位点），
 *     供每个场所同时展示「距城市中心」与「距当前位置」两个距离。
 * @param {string} city 目的地城市
 * @param {object|null} origin 可选 {lat, lon} 设备真实定位
 * @returns {null|{lat, lon, from, cityCenter, userOrigin}}
 */
function resolveCenter(city, origin) {
    var cc = cityProfiles.coords(city);
    var cityCenter = (cc && cc.lat && cc.lon) ? { lat: Number(cc.lat), lon: Number(cc.lon) } : null;
    var originPt = (origin && Number(origin.lat) && Number(origin.lon))
        ? { lat: Number(origin.lat), lon: Number(origin.lon) } : null;
    var base = null;
    if (!originPt) {
        base = cityCenter ? { lat: cityCenter.lat, lon: cityCenter.lon, from: '城市中心' } : null;
    } else if (cityCenter && distanceKm(originPt.lat, originPt.lon, cityCenter.lat, cityCenter.lon) > 80) {
        base = { lat: cityCenter.lat, lon: cityCenter.lon, from: '城市中心' };
    } else {
        base = { lat: originPt.lat, lon: originPt.lon, from: '当前位置' };
    }
    if (!base) return null;
    base.cityCenter = cityCenter;
    base.userOrigin = originPt;
    return base;
}

/**
 * 统一计算一个场所的距离字段（无坐标或基准缺失时均为 0，界面据此隐藏）。
 * @returns {{distanceKm:number, distanceFrom:string, cityDistKm:number, originDistKm:number}}
 */
function distanceFields(lat, lon, center) {
    var out = { distanceKm: 0, distanceFrom: '', cityDistKm: 0, originDistKm: 0 };
    var la = Number(lat);
    var lo = Number(lon);
    if (!center || !la || !lo) return out;
    // 展示用距离：100 km 以上取整（跨城距离不需要小数位），100 km 内保留 1 位小数
    var disp = function (d) { return d >= 100 ? Math.round(d) : d; };
    out.distanceKm = distanceKm(center.lat, center.lon, la, lo);
    out.distanceFrom = out.distanceKm ? center.from : '';
    if (center.cityCenter) out.cityDistKm = disp(distanceKm(center.cityCenter.lat, center.cityCenter.lon, la, lo));
    if (center.userOrigin) out.originDistKm = disp(distanceKm(center.userOrigin.lat, center.userOrigin.lon, la, lo));
    return out;
}

/** 为场所记录补充距离、来源、exact 等展示字段 */
function toFoodItem(p, center, extra) {
    var df = distanceFields(p.lat, p.lon, center);
    return Object.assign({
        name: p.name,
        kind: 'food',
        category: p.category || '当地餐饮',
        address: p.address || '',
        lat: p.lat || null,
        lon: p.lon || null,
        avgPrice: (p.avgPrice === 0 || p.avgPrice) ? p.avgPrice : null,
        signature: p.signature || '',
        highlight: '',
        ticket: '',
        chain: !!p.chain,
        exact: false,
        matched: '',
        distanceKm: df.distanceKm,
        distanceFrom: df.distanceFrom,
        cityDistKm: df.cityDistKm,
        originDistKm: df.originDistKm,
        source: p.osm ? '全国开放地图库·OpenStreetMap 参考' : '内置精选场所库·参考',
        live: false,
    }, extra || {});
}

function toSpotItem(p, center, extra) {
    var df = distanceFields(p.lat, p.lon, center);
    var cat = p.type || '景点';
    if (p.osm && p.subtype) cat = (p.type || '其他') + '·' + p.subtype;
    return Object.assign({
        name: p.name,
        kind: 'spot',
        type: p.type || '景点',
        category: cat,
        address: p.address || '',
        lat: p.lat || null,
        lon: p.lon || null,
        avgPrice: null,
        signature: '',
        highlight: p.highlight || '',
        ticket: p.ticket || '',
        exact: false,
        matched: '',
        distanceKm: df.distanceKm,
        distanceFrom: df.distanceFrom,
        cityDistKm: df.cityDistKm,
        originDistKm: df.originDistKm,
        source: p.osm ? '全国开放地图库·OpenStreetMap 参考' : '内置精选场所库·参考',
        live: false,
    }, extra || {});
}

/** 美食关键词打分：命中名称/类别/招牌/地址分别计分 */
function foodScore(p, kw) {
    var k = String(kw || '').trim();
    if (!k) return 0;
    var words = FOOD_SYNONYMS[k] || [k];
    var name = p.name || '';
    var cat = p.category || '';
    var sig = p.signature || '';
    var addr = p.address || '';
    var best = 0;
    words.forEach(function (w) {
        var s = 0;
        if (name.indexOf(w) >= 0) s += 14;
        if (cat.indexOf(w) >= 0) s += 10;
        if (sig.indexOf(w) >= 0) s += 8;
        if (addr.indexOf(w) >= 0) s += 2;
        // 关键词较长时，再按包含关系做一次兜底（如「本地菜」→「本帮菜」）
        if (!s && k.length >= 2 && (name.indexOf(k) >= 0 || cat.indexOf(k) >= 0)) s += 6;
        if (s > best) best = s;
    });
    return best;
}

/** 景点关键词打分（用于「其他」自定义输入） */
function spotScore(p, kw) {
    var k = String(kw || '').trim();
    if (!k) return 0;
    var words = SPOT_SYNONYMS[k] || [k];
    var hay = [p.name, p.type, p.category, p.highlight, p.address].join(' ');
    var best = 0;
    words.forEach(function (w) {
        if (hay.indexOf(w) >= 0) {
            var s = 6;
            if ((p.name || '').indexOf(w) >= 0) s += 8;
            if ((p.type || '').indexOf(w) >= 0) s += 6;
            if (s > best) best = s;
        }
    });
    return best;
}

/** 按距离排序（无坐标的排后） */
function byDistance(a, b) {
    var da = a.distanceKm || 99999;
    var db = b.distanceKm || 99999;
    return da - db;
}

/** 把地图选点整理成展示条目 */
function picksToItems(pref, kind, center) {
    return (pref.picks || []).filter(function (x) { return x.kind === kind; }).map(function (x) {
        var lat = Number(x.lat) || null;
        var lon = Number(x.lon) || null;
        var df = distanceFields(lat, lon, center);
        return {
            name: x.name || '地图选点',
            kind: kind,
            category: kind === 'food' ? '地图选点·餐饮' : '地图选点·景点',
            address: x.address || '',
            lat: lat,
            lon: lon,
            avgPrice: null,
            signature: '',
            highlight: '来自微信地图选点，位置为真实地点',
            ticket: '',
            exact: true,
            matched: '地图选点',
            distanceKm: df.distanceKm,
            distanceFrom: df.distanceFrom,
            cityDistKm: df.cityDistKm,
            originDistKm: df.originDistKm,
            source: '地图选点·微信原生地图',
            live: true,
        };
    });
}

/**
 * 按偏好检索目的地真实场所（核心入口）。
 * @param {string} city 目的地城市
 * @param {object|string} prefInput 结构化偏好或旧版偏好文本
 * @param {object} origin 可选 {lat, lon} 真实定位点
 * @returns {object} {
 *   city, covered, foods, spots, recommendedSpots, list, groups,
 *   source, live, fallbackText, note, emptyPref
 * }
 */
function searchPreference(city, prefInput, origin) {
    var pref = normalizePref(prefInput);
    var rc = resolveCity(city);
    var cityName = rc.city;
    var data = rc.data;
    var center = resolveCenter(cityName, origin);
    var covered = !!data;

    var emptyResult = {
        city: cityName, covered: covered, foods: [], spots: [], recommendedSpots: [],
        list: [], groups: [], source: '', live: false, fallbackText: '', note: '', emptyPref: true,
        originOk: !!(center && center.userOrigin),   // 是否传入真实定位（用于「距当前位置」）
        query: { foods: pref.foods, spotTypes: pref.spotTypes, other: pref.other, otherMode: pref.otherMode },
    };
    if (isEmptyPref(pref)) {
        emptyResult.source = '未填写偏好，不推荐具体场所';
        return emptyResult;
    }
    // 未选择目的地：只展示地图选点结果，不检索任何城市
    if (!cityName) {
        var pk = picksToItems(pref, 'food', null).concat(picksToItems(pref, 'spot', null));
        if (pk.length) {
            emptyResult.emptyPref = false;
            emptyResult.foods = pk.filter(function (x) { return x.kind === 'food'; });
            emptyResult.spots = pk.filter(function (x) { return x.kind === 'spot'; });
            emptyResult.list = pk;
            emptyResult.groups = [{ key: 'picked', title: '地图选点', keyword: '地图选点', note: '', items: pk }];
            emptyResult.source = '地图选点·微信原生地图';
            emptyResult.note = '尚未选择目的地城市：以下仅展示你在地图上选择的真实地点；选择城市后可检索当地真实门店与景点。';
        } else {
            emptyResult.emptyPref = false;
            emptyResult.source = '未选择目的地';
            emptyResult.note = '请先在「地点」选择目的地城市，才能检索当地真实门店与景点。';
        }
        return emptyResult;
    }

    var foodsAll = (data ? data.foods : []).map(function (p) { return toFoodItem(p, center); });
    var spotsAll = (data ? data.spots : []).map(function (p) { return toSpotItem(p, center); });
    // 开放地图库条目常缺门牌：统一补一句如实的地址占位，避免界面出现空白地址
    foodsAll.forEach(function (it) {
        if (!it.address) it.address = it.source.indexOf('OpenStreetMap') >= 0 ? (cityName + '（开放地图未收录门牌）') : '';
    });
    spotsAll.forEach(function (it) {
        if (!it.address) it.address = it.source.indexOf('OpenStreetMap') >= 0 ? (cityName + '（开放地图未收录门牌）') : '';
    });

    // 开放地图在本市缺少独立餐饮门店时：借用 150 公里内最近城市的独立门店并如实标注
    var borrowNote = '';
    if (pref.foods && pref.foods.length) {
        var localIndep = foodsAll.filter(function (x) { return !x.chain; }).length;
        if (!foodsAll.length || localIndep < 3) {
            var nb = neighborFoods(cityName);
            if (nb) {
                var existFood = {};
                foodsAll.forEach(function (x) { existFood[x.name] = true; });
                var extra = [];
                nb.foods.forEach(function (p) {
                    if (p.chain || existFood[p.name]) return;
                    existFood[p.name] = true;
                    var it = toFoodItem(p, center);
                    if (!it.address) it.address = nb.name + '（开放地图未收录门牌）';
                    extra.push(it);
                });
                if (extra.length) {
                    foodsAll = foodsAll.concat(extra);
                    borrowNote = '「' + cityName + '」开放地图收录的独立餐饮门店较少，已补充邻近城市「' + nb.name + '」的真实门店';
                }
            }
        }
    }

    // —— 1. 美食门店 ——
    var foodItems = picksToItems(pref, 'food', center);
    var foodNotes = [];
    if (borrowNote) foodNotes.push(borrowNote);
    var foodKeywords = pref.foods || [];
    if (foodKeywords.length) {
        var fMatched = [];
        var fMissed = [];
        foodKeywords.forEach(function (kw) {
            if (isGenericFood(kw)) {
                var poolG = foodsAll.filter(function (p) { return !p.chain; });
                if (poolG.length < 3) poolG = foodsAll;
                poolG.slice().sort(byDistance).forEach(function (p) {
                    fMatched.push(Object.assign({}, p, { exact: true, matched: '当地美食' }));
                });
                return;
            }
            var scored = foodsAll.map(function (p) { return { p: p, s: foodScore(p, kw) }; })
                .filter(function (x) { return x.s > 0; })
                .sort(function (a, b) { return b.s - a.s || byDistance(a.p, b.p); });
            if (scored.length) {
                scored.slice(0, 3).forEach(function (x) {
                    fMatched.push(Object.assign({}, x.p, { exact: true, matched: kw }));
                });
            } else {
                fMissed.push(kw);
            }
        });
        // 去重（同名只保留首次、优先精确命中）
        var seenF = {};
        var fDedup = [];
        fMatched.forEach(function (it) {
            if (seenF[it.name]) return;
            seenF[it.name] = true;
            fDedup.push(it);
        });
        fDedup.sort(function (a, b) { return (b.exact ? 1 : 0) - (a.exact ? 1 : 0) || byDistance(a, b); });
        fDedup = fDedup.slice(0, 6);
        if (fDedup.length) {
            foodItems = foodItems.concat(fDedup);
            if (fMissed.length) foodNotes.push('「' + fMissed.join('、') + '」未找到直接匹配门店，已补充当地同类推荐');
        } else if (foodsAll.length) {
            var poolF = foodsAll.filter(function (p) { return !p.chain; });
            if (poolF.length < 3) poolF = foodsAll;
            poolF.slice().sort(byDistance).slice(0, 3).forEach(function (p) {
                foodItems.push(Object.assign({}, p, { exact: false, matched: foodKeywords.join('、') }));
            });
            foodNotes.push('未找到「' + foodKeywords.join('、') + '」的直接匹配门店，以下为' + cityName + '当地同类推荐');
        } else if (!picksToItems(pref, 'food', center).length) {
            foodNotes.push('未找到与「' + foodKeywords.join('、') + '」匹配的门店');
        }
    }
    // 美食条目去重并限制数量
    var seenFood = {};
    foodItems = foodItems.filter(function (it) {
        if (seenFood[it.name]) return false;
        seenFood[it.name] = true;
        return true;
    }).slice(0, 6);

    // —— 2. 景点场所 ——
    var spotItems = picksToItems(pref, 'spot', center);
    var spotNotes = [];
    var selectedTypes = pref.spotTypes || [];
    if (selectedTypes.length) {
        var sMatched = [];
        selectedTypes.forEach(function (t) {
            if (t !== '其他') {
                spotsAll.filter(function (p) { return p.type === t; }).sort(byDistance).slice(0, 3).forEach(function (p) {
                    sMatched.push(Object.assign({}, p, { exact: true, matched: t }));
                });
                return;
            }
            // 其他：自定义输入 or 推荐
            if (pref.otherMode === 'recommend') {
                // 「推荐」：按 其他 → 历史 → 人文 → 自然 各取最近 1 个，保证类型多样
                var pickedRec = [];
                ['其他', '历史类', '人文类', '自然景观'].forEach(function (tp) {
                    var one = spotsAll.filter(function (p) { return p.type === tp; }).sort(byDistance)[0];
                    if (one && pickedRec.indexOf(one) < 0) pickedRec.push(one);
                });
                if (pickedRec.length < 3) {
                    spotsAll.slice().sort(byDistance).forEach(function (p) {
                        if (pickedRec.length < 3 && pickedRec.indexOf(p) < 0) pickedRec.push(p);
                    });
                }
                pickedRec.slice(0, 3).forEach(function (p) {
                    sMatched.push(Object.assign({}, p, { exact: true, matched: '其他·推荐' }));
                });
                return;
            }
            var kw = pref.other;
            if (kw) {
                var scoredS = spotsAll.map(function (p) { return { p: p, s: spotScore(p, kw) }; })
                    .filter(function (x) { return x.s > 0; })
                    .sort(function (a, b) { return b.s - a.s || byDistance(a.p, b.p); });
                if (scoredS.length) {
                    scoredS.slice(0, 3).forEach(function (x) {
                        sMatched.push(Object.assign({}, x.p, { exact: true, matched: '其他·' + kw }));
                    });
                } else {
                    spotNotes.push('未找到「' + kw + '」类场所；');
                }
                return;
            }
            // 只选了「其他」未填内容：给出带「其他」标签的场所（主题乐园/动物园等）
            spotsAll.filter(function (p) { return p.type === '其他'; }).sort(byDistance).forEach(function (p) {
                sMatched.push(Object.assign({}, p, { exact: true, matched: '其他' }));
            });
        });
        var seenS = {};
        var sDedup = [];
        sMatched.forEach(function (it) {
            if (seenS[it.name]) return;
            seenS[it.name] = true;
            sDedup.push(it);
        });
        sDedup = sDedup.slice(0, 6);
        if (sDedup.length) {
            spotItems = spotItems.concat(sDedup);
        } else if (spotsAll.length) {
            spotsAll.slice().sort(byDistance).slice(0, 3).forEach(function (p) {
                spotItems.push(Object.assign({}, p, { exact: false, matched: selectedTypes.join('、') }));
            });
            spotNotes.push('未找到所选类型的直接匹配，以下为' + cityName + '热门场所推荐');
        } else if (!picksToItems(pref, 'spot', center).length) {
            spotNotes.push('未找到与所选景点类型匹配的场所');
        }
    }
    var seenSpot = {};
    spotItems = spotItems.filter(function (it) {
        if (seenSpot[it.name]) return false;
        seenSpot[it.name] = true;
        return true;
    }).slice(0, 6);

    // —— 3. 目的地推荐场所（当用户没选景点类型时，供时间轴落地真实景点） ——
    var recommendedSpots = [];
    if (spotsAll.length) {
        var order = ['历史类', '人文类', '自然景观', '其他'];
        order.forEach(function (t) {
            spotsAll.filter(function (p) { return p.type === t; }).sort(byDistance).slice(0, 2).forEach(function (p) {
                if (recommendedSpots.length < 6) recommendedSpots.push(p);
            });
        });
    }

    // —— 4. 分组 ——
    var spotKeyword = selectedTypes.map(function (t) {
        if (t !== '其他') return t;
        if (pref.otherMode === 'recommend') return '其他·推荐';
        return pref.other ? ('其他·' + pref.other) : '其他';
    }).join('、');
    var foodKeyword = foodKeywords.join('、') || (picksToItems(pref, 'food', center).length ? '地图选点' : '');
    var groups = [];
    if (foodItems.length) {
        groups.push({ key: 'food', title: '美食门店', keyword: foodKeyword, note: foodNotes.join('；'), items: foodItems });
    }
    if (spotItems.length) {
        groups.push({ key: 'spot', title: '景点场所', keyword: spotKeyword || (picksToItems(pref, 'spot', center).length ? '地图选点' : ''), note: spotNotes.join('；'), items: spotItems });
    }

    // —— 5. 说明与来源 ——
    var note = '';
    var fallbackText = foodNotes.concat(spotNotes).filter(Boolean).join('；');
    var source = '精选场所库 · 参考（地址/坐标/人均门票均为公开参考，营业状态以现场为准）';
    if (data && data.open && data.curated) {
        source = '精选场所库 + 全国开放地图库（OpenStreetMap）·参考（地址/坐标来自公开数据，营业状态以现场为准）';
    } else if (data && data.open) {
        source = '全国开放地图库（OpenStreetMap 开放数据）·参考（地址/坐标为公开参考，部分门店详细门牌未收录，营业状态以现场为准）';
    }
    if (!covered) {
        source = '未收录该城市场所库';
        fallbackText = '';
        groups.forEach(function (g) { g.note = ''; });
        if (groups.length) {
            note = '暂未收录「' + (cityName || '该城市') + '」的场所库，以下仅展示你用地图选择的真实地点；可继续用「地图选点」添加，或在 utils/poi-api.js 配置腾讯位置服务 Key 开启实时检索。';
        } else {
            note = '暂未收录「' + (cityName || '该城市') + '」的景点与门店数据，未编造结果。你可以在「偏好」面板点「地图选点」从微信地图选择真实地点，或在 utils/poi-api.js 配置腾讯位置服务 Key 开启实时检索。';
        }
    } else if (!foodItems.length && !spotItems.length) {
        note = '已识别偏好，但在「' + cityName + '」场所库中未找到可落地场所；可换个关键词，或用「地图选点」指定具体地点。';
    }
    var pickedCount = (pref.picks || []).length;
    if (pickedCount && covered) {
        note = note || ('已优先纳入你在地图上选择的 ' + pickedCount + ' 个真实地点。');
    }

    var list = [];
    var seenAll = {};
    foodItems.concat(spotItems).forEach(function (it) {
        var key = it.kind + '|' + it.name;
        if (seenAll[key]) return;
        seenAll[key] = true;
        list.push(it);
    });

    return {
        city: cityName,
        covered: covered,
        foods: foodItems,
        spots: spotItems,
        recommendedSpots: recommendedSpots,
        list: list,
        groups: groups,
        source: source,
        live: false,
        fallbackText: fallbackText,
        note: note,
        emptyPref: false,
        originOk: !!(center && center.userOrigin),   // 是否传入真实定位（用于「距当前位置」）
        query: { foods: pref.foods, spotTypes: pref.spotTypes, other: pref.other, otherMode: pref.otherMode },
    };
}

/** 兼容旧调用：返回旧结构 { list, source, live, fallbackText } */
function searchPois(city, preferenceText, origin) {
    var r = searchPreference(city, preferenceText, origin);
    return { list: r.list, source: r.source, live: r.live, fallbackText: r.fallbackText };
}

module.exports = {
    searchPreference,
    searchPois,
    normalizePref,
    resolveCity,
    distanceKm,
    distanceFields,
};
