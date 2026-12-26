/**
 * 目的地偏好落地 · 内置真实门店与场所库（离线可用，无 Key）
 * ============================================================
 * 目的：让「偏好」从抽象标签（如「杭帮菜」「火锅」「拍照」）落到目的地附近
 *       具体可去的门店/场所，给出店名、地址、坐标、人均与招牌，
 *       并在方案页地图与按天时间轴中真实反馈给用户。
 *
 * 数据边界（必须如实标注）：
 *   - 门店名称、地址、坐标为真实知名门店的公开位置信息，人均与招牌为参考值；
 *   - 不代表实时营业状态、排队情况或实时成交价，界面统一标注「内置门店库·参考」；
 *   - 若用户在 utils/poi-api.js 配置腾讯位置服务 Key，则优先走实时 POI 检索，
 *     本库作为断网/无 Key/接口失败时的兜底。
 *
 * 依赖：city-profiles.js（城市名归一与城市中心坐标）。
 * 调用方：utils/poi-api.js、utils/plan-engine.js。
 */
var cityProfiles = require('./city-profiles');

/**
 * 门店库：city -> [{ name, category, keywords, address, lat, lon, avgPrice, signature }]
 * 坐标采用 gcj02（与 wx.getLocation 及微信原生 <map> 一致）。
 */
var POI_DB = {
    '杭州': [
        {
            name: '楼外楼（孤山路店）', category: '杭帮菜',
            keywords: ['杭帮菜', '东坡肉', '西湖醋鱼', '龙井虾仁', '楼外楼', '老字号', '美食', '餐厅'],
            address: '杭州市西湖区孤山路30号（西泠桥畔）', lat: 30.2567, lon: 120.1433,
            avgPrice: 120, signature: '西湖醋鱼、东坡肉、龙井虾仁',
        },
        {
            name: '知味观（湖滨总店）', category: '杭帮菜·小吃',
            keywords: ['杭帮菜', '小吃', '小笼包', '猫耳朵', '片儿川', '知味观', '老字号', '美食', '餐厅'],
            address: '杭州市上城区仁和路83号（湖滨步行街旁）', lat: 30.2562, lon: 120.1634,
            avgPrice: 60, signature: '鲜肉小笼、猫耳朵、片儿川',
        },
        {
            name: '新白鹿餐厅（湖滨银泰in77店）', category: '杭帮菜',
            keywords: ['杭帮菜', '新白鹿', '糖醋排骨', '性价比', '美食', '餐厅'],
            address: '杭州市上城区延安路258号湖滨银泰in77 C区3楼', lat: 30.2526, lon: 120.1638,
            avgPrice: 75, signature: '糖醋排骨、蛋黄鸡翅、东坡肉',
        },
        {
            name: '绿茶餐厅（龙井路总店）', category: '杭帮菜·融合菜',
            keywords: ['杭帮菜', '绿茶', '龙井', '烤鸡', '美食', '餐厅'],
            address: '杭州市西湖区龙井路83号', lat: 30.2318, lon: 120.1205,
            avgPrice: 85, signature: '绿茶烤鸡、面包诱惑、龙井虾仁',
        },
        {
            name: '山外山（玉泉店）', category: '杭帮菜',
            keywords: ['杭帮菜', '山外山', '宋嫂鱼羹', '老字号', '美食', '餐厅'],
            address: '杭州市西湖区玉泉路8号（植物园旁）', lat: 30.2462, lon: 120.1258,
            avgPrice: 150, signature: '宋嫂鱼羹、干炸响铃、东坡肉',
        },
        {
            name: '杭州酒家（延安路店）', category: '杭帮菜',
            keywords: ['杭帮菜', '杭州酒家', '叫花鸡', '老字号', '美食', '餐厅'],
            address: '杭州市上城区延安路205号', lat: 30.2544, lon: 120.1648,
            avgPrice: 95, signature: '叫花鸡、东坡肉、西湖醋鱼',
        },
        {
            name: '湖畔居茶楼（湖滨店）', category: '茶馆·茶点',
            keywords: ['茶馆', '龙井', '喝茶', '放松慢游', '拍照', '湖景'],
            address: '杭州市上城区圣塘景区1号（西湖边）', lat: 30.2549, lon: 120.1506,
            avgPrice: 120, signature: '西湖龙井、西湖茶点',
        },
        {
            name: '浙江省博物馆之江馆', category: '博物馆',
            keywords: ['人文历史', '博物馆', '之江馆', '亲子', '室内'],
            address: '杭州市西湖区之江文化中心（文景路）', lat: 30.1738, lon: 120.0912,
            avgPrice: 0, signature: '浙江古代史、宋韵文化展',
        },
    ],
    '成都': [
        {
            name: '小龙坎老火锅（春熙路店）', category: '火锅',
            keywords: ['火锅', '川菜', '小龙坎', '毛肚', '美食', '餐厅'],
            address: '成都市锦江区春熙路商圈', lat: 30.6558, lon: 104.0810,
            avgPrice: 110, signature: '鲜毛肚、鸭肠、牛油锅底',
        },
        {
            name: '蜀大侠火锅（春熙路店）', category: '火锅',
            keywords: ['火锅', '川菜', '蜀大侠', '美食', '餐厅'],
            address: '成都市锦江区春熙路商圈', lat: 30.6545, lon: 104.0790,
            avgPrice: 105, signature: '一帅九将、太极牛肉、冰川鹅肠',
        },
        {
            name: '陈麻婆豆腐（骡马市店）', category: '川菜',
            keywords: ['川菜', '麻婆豆腐', '陈麻婆', '老字号', '美食', '餐厅'],
            address: '成都市青羊区西玉龙街197号', lat: 30.6650, lon: 104.0630,
            avgPrice: 55, signature: '麻婆豆腐、夫妻肺片、宫保鸡丁',
        },
        {
            name: '钟水饺（提督街总店）', category: '小吃',
            keywords: ['小吃', '钟水饺', '川菜', '老字号', '美食'],
            address: '成都市青羊区提督街', lat: 30.6580, lon: 104.0680,
            avgPrice: 35, signature: '钟水饺、龙抄手、甜水面',
        },
        {
            name: '鹤鸣茶社', category: '茶馆',
            keywords: ['茶馆', '盖碗茶', '放松慢游', '拍照', '人民公园'],
            address: '成都市青羊区少城路12号人民公园内', lat: 30.6595, lon: 104.0560,
            avgPrice: 30, signature: '盖碗茶、采耳、竹椅慢坐',
        },
        {
            name: '成都大熊猫繁育研究基地', category: '亲子·地标',
            keywords: ['亲子', '熊猫', '拍照', '带娃'],
            address: '成都市成华区熊猫大道1375号', lat: 30.7330, lon: 104.1460,
            avgPrice: 55, signature: '大熊猫幼崽别墅、月亮产房',
        },
    ],
    '厦门': [
        {
            name: '月华沙茶面（镇邦路店）', category: '闽南小吃',
            keywords: ['沙茶面', '小吃', '闽南', '月华', '美食'],
            address: '厦门市思明区镇邦路78号', lat: 24.4805, lon: 118.0830,
            avgPrice: 25, signature: '沙茶面（加料自选）、花生汤',
        },
        {
            name: '1980烧肉粽（中山路店）', category: '闽南小吃',
            keywords: ['烧肉粽', '小吃', '闽南', '美食', '老字号'],
            address: '厦门市思明区中山路商圈', lat: 24.4785, lon: 118.0810,
            avgPrice: 30, signature: '烧肉粽、沙茶肉串、扁食汤',
        },
        {
            name: '临家闽南菜（环岛路店）', category: '闽南菜',
            keywords: ['闽南菜', '姜母鸭', '海蛎煎', '临家', '美食', '餐厅'],
            address: '厦门市思明区环岛南路', lat: 24.4510, lon: 118.1260,
            avgPrice: 110, signature: '姜母鸭、海蛎煎、土笋冻',
        },
        {
            name: '好德来姜母鸭（中山路店）', category: '闽南菜',
            keywords: ['姜母鸭', '闽南菜', '美食', '餐厅'],
            address: '厦门市思明区中山路商圈', lat: 24.4790, lon: 118.0840,
            avgPrice: 60, signature: '砂锅姜母鸭、面线糊',
        },
        {
            name: '南普陀寺', category: '人文·地标',
            keywords: ['人文历史', '寺庙', '拍照', '素饼'],
            address: '厦门市思明区五老峰下（鹭江道旁）', lat: 24.4790, lon: 118.0950,
            avgPrice: 0, signature: '天王殿、素饼、放生池',
        },
    ],
    '苏州': [
        {
            name: '松鹤楼（观前街店）', category: '苏帮菜',
            keywords: ['苏帮菜', '松鼠鳜鱼', '松鹤楼', '老字号', '美食', '餐厅'],
            address: '苏州市姑苏区太监弄72号（观前街）', lat: 31.3110, lon: 120.6200,
            avgPrice: 140, signature: '松鼠鳜鱼、响油鳝糊、清炒虾仁',
        },
        {
            name: '得月楼（观前店）', category: '苏帮菜',
            keywords: ['苏帮菜', '得月楼', '老字号', '美食', '餐厅'],
            address: '苏州市姑苏区太监弄43号', lat: 31.3104, lon: 120.6192,
            avgPrice: 130, signature: '松鼠鳜鱼、莼菜银鱼羹、苏式点心',
        },
        {
            name: '哑巴生煎（临顿路店）', category: '苏式小吃',
            keywords: ['生煎', '小吃', '苏式', '美食'],
            address: '苏州市姑苏区临顿路温家岸12号', lat: 31.3150, lon: 120.6240,
            avgPrice: 25, signature: '哑巴生煎、牛肉粉丝汤',
        },
    ],
    '南京': [
        {
            name: '南京大牌档（夫子庙店）', category: '金陵菜',
            keywords: ['金陵菜', '南京菜', '盐水鸭', '美食', '餐厅', '老字号'],
            address: '南京市秦淮区夫子庙商圈', lat: 32.0210, lon: 118.7860,
            avgPrice: 85, signature: '盐水鸭、民国美龄粥、糖芋苗',
        },
        {
            name: '韩复兴（中山北路店）', category: '金陵菜·熟食',
            keywords: ['盐水鸭', '金陵菜', '韩复兴', '老字号', '美食'],
            address: '南京市鼓楼区中山北路105号', lat: 32.0660, lon: 118.7680,
            avgPrice: 60, signature: '盐水鸭、桂花鸭、鸭油烧饼',
        },
        {
            name: '鸡鸣汤包（老门东店）', category: '小吃',
            keywords: ['汤包', '小吃', '美食', '金陵'],
            address: '南京市秦淮区老门东历史街区', lat: 32.0110, lon: 118.7840,
            avgPrice: 35, signature: '鸡汁汤包、鸭血粉丝汤',
        },
    ],
    '北京': [
        {
            name: '四季民福烤鸭店（故宫店）', category: '京菜·烤鸭',
            keywords: ['烤鸭', '京菜', '四季民福', '美食', '餐厅'],
            address: '北京市东城区南池子大街11号（故宫东门旁）', lat: 39.9135, lon: 116.4050,
            avgPrice: 160, signature: '北京烤鸭、贝勒烤肉、宫廷小吃',
        },
        {
            name: '便宜坊烤鸭（鲜鱼口店）', category: '京菜·烤鸭',
            keywords: ['烤鸭', '京菜', '便宜坊', '老字号', '美食', '餐厅'],
            address: '北京市东城区前门鲜鱼口街', lat: 39.8950, lon: 116.3990,
            avgPrice: 130, signature: '焖炉烤鸭、蔬香酥皮鸭',
        },
        {
            name: '姚记炒肝（鼓楼店）', category: '北京小吃',
            keywords: ['小吃', '炒肝', '包子', '老字号', '美食'],
            address: '北京市东城区鼓楼东大街311号', lat: 39.9410, lon: 116.4020,
            avgPrice: 40, signature: '炒肝、猪肉大葱包子、卤煮',
        },
    ],
    '上海': [
        {
            name: '老吉士酒家（天平路店）', category: '本帮菜',
            keywords: ['本帮菜', '红烧肉', '老吉士', '美食', '餐厅'],
            address: '上海市徐汇区天平路41号', lat: 31.2050, lon: 121.4430,
            avgPrice: 180, signature: '红烧肉、葱烤鲫鱼、蟹粉豆腐',
        },
        {
            name: '绿波廊（豫园店）', category: '本帮菜·点心',
            keywords: ['本帮菜', '绿波廊', '小笼', '老字号', '美食', '餐厅'],
            address: '上海市黄浦区豫园路115号', lat: 31.2270, lon: 121.4920,
            avgPrice: 150, signature: '蟹粉小笼、眉毛酥、松鼠鳜鱼',
        },
        {
            name: '大壶春（四川中路店）', category: '上海小吃',
            keywords: ['生煎', '小吃', '大壶春', '老字号', '美食'],
            address: '上海市黄浦区四川中路136号', lat: 31.2400, lon: 121.4900,
            avgPrice: 30, signature: '全发面生煎、牛肉粉丝汤',
        },
    ],
};

/** 兜底：任意城市按偏好类别给出可落地的具体品类建议（无具体门店时不编造店名） */
var CATEGORY_FALLBACK = {
    '美食': { category: '当地特色餐饮', signature: '建议在目的地老城区或商圈选择本地人常去的门店' },
    '拍照': { category: '城市地标', signature: '建议选择地标景观与日落机位' },
    '人文历史': { category: '博物馆与古迹', signature: '建议安排当地博物馆与历史街区' },
    '亲子': { category: '亲子场所', signature: '建议安排动物园/科技馆等亲子友好场所' },
    '放松慢游': { category: '茶馆与公园', signature: '建议安排茶馆、公园与慢行街区' },
    '户外徒步': { category: '户外线路', signature: '建议安排城市绿道或近郊步道' },
    '早起避峰': { category: '错峰时段', signature: '建议 08:30 前到达热门景点' },
};

/** 两点间直线距离（公里，Haversine） */
function distanceKm(lat1, lon1, lat2, lon2) {
    if (lat1 === undefined || lon1 === undefined || lat2 === undefined || lon2 === undefined) return 0;
    var rad = function (d) { return d * Math.PI / 180; };
    var R = 6371;
    var dLat = rad(lat2 - lat1);
    var dLon = rad(lon2 - lon1);
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

/**
 * 按目的地与偏好文本检索具体门店/场所。
 * @param {string} city 目的地城市
 * @param {string} preferenceText 原始偏好文本，如「杭帮菜」「火锅 · 拍照」
 * @param {object} origin 可选 {lat, lon} 真实定位坐标，用于计算距离并排序
 * @returns {{list: Array, source: string, live: boolean}}
 */
function searchPois(city, preferenceText, origin) {
    var c = cityProfiles.normalizeCity(city || '');
    var raw = String(preferenceText || '').trim();
    // 未填写偏好时不擅自推荐具体门店，保持原有模板时间轴
    if (!raw) {
        return { list: [], source: '未填写偏好，不推荐具体门店', live: false, fallbackText: '' };
    }
    var tokens = raw.split(/\s*[·,，、/；;]\s*/).filter(Boolean);
    var db = POI_DB[c] || [];
    var center = (origin && origin.lat && origin.lon)
        ? origin : (cityProfiles.coords(c) || { lat: 30.27, lon: 120.15 });
    // 若定位点离目的地超过 80km（人在外地规划异地行程），距离应以目的地市中心为基准
    if (origin && origin.lat && origin.lon && cityProfiles.coords(c)) {
        var cc = cityProfiles.coords(c);
        if (distanceKm(origin.lat, origin.lon, cc.lat, cc.lon) > 80) center = cc;
    }

    var scored = db.map(function (p) {
        var score = 0;
        var hay = (p.name + ' ' + p.category + ' ' + p.signature + ' ' + p.keywords.join(' '));
        tokens.forEach(function (t) {
            var key = String(t).trim();
            if (!key) return;
            if (hay.indexOf(key) >= 0) score += 10;                 // 精确命中菜名/店名/标签
            if (p.keywords.some(function (k) { return k.indexOf(key) >= 0 || key.indexOf(k) >= 0; })) score += 4;
            // 常见菜系同义归并：杭帮菜/苏帮菜/本帮菜都属于「地方菜 → 美食」
            if (/(菜|小吃|火锅|烧烤|面|茶)/.test(key) && /(美食|餐厅|小吃|菜)/.test(hay)) score += 2;
        });
        var dist = distanceKm(center.lat, center.lon, p.lat, p.lon);
        return Object.assign({}, p, {
            city: c,
            distanceKm: dist,
            _score: score,
            source: '内置门店库·参考',
            live: false,
        });
    });

    scored.sort(function (a, b) {
        if (b._score !== a._score) return b._score - a._score;
        return a.distanceKm - b.distanceKm;
    });

    // 精确命中（菜名/店名/标签）优先，不足 4 条时按距离补同类门店，并逐条标注是否精确命中
    var strong = scored.filter(function (p) { return p._score >= 4; });
    var related = scored.filter(function (p) { return p._score > 0 && p._score < 4; });
    var picked = strong.slice(0, 4);
    if (picked.length < 4) {
        related.forEach(function (p) { if (picked.length < 4 && picked.indexOf(p) === -1) picked.push(p); });
    }
    if (picked.length < 4) {
        scored.forEach(function (p) { if (picked.length < 4 && picked.indexOf(p) === -1) picked.push(p); });
    }
    var list = picked.map(function (p) {
        return {
            name: p.name,
            category: p.category,
            address: p.address,
            lat: p.lat,
            lon: p.lon,
            avgPrice: p.avgPrice,
            signature: p.signature,
            distanceKm: p.distanceKm,
            source: p.source,
            live: p.live,
            exact: p._score >= 4,
        };
    });

    return {
        list: list,
        source: '内置门店库·参考（地址与人均参考，营业状态以门店为准）',
        live: false,
        fallbackText: strong.length ? '' : (CATEGORY_FALLBACK[tokens[0]] ? CATEGORY_FALLBACK[tokens[0]].signature : ''),
    };
}

module.exports = {
    POI_DB,
    distanceKm,
    searchPois,
};
