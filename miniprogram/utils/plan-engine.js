/**
 * 可行旅游方案生成引擎（核心功能 / P0）
 * ============================================================
 * 对应《同行软件设计方案》第四章：输入要素 → 硬约束过滤 → 评分模型
 *   → 候选方案生成 → 结果解释与人工确认。
 *
 * 设计原则：
 *   - 不是模板直出：先按硬约束排除不可行组合，再按 7 维加权评分排序。
 *   - 可解释：每个候选保留 scoreDetails（维度/值/权重/理由/来源），用户可核查。
 *   - 动态权重：预算敏感提高成本权重，携老带幼提高时间与风险权重，晴天拍照提高天气与体验权重。
 *   - 风险扣分：路况/天气风险作为负向扣分。
 *   - 不超 3 个候选，避免选择过载；每个候选标注 source（AI 助手生成 / 用户修正后生成）。
 *
 * 依赖：city-profiles.js（城市画像与报价）。
 * 真实能力边界：本地确定性规则 + 内置模板，报价为参考价；不虚构实时数据。
 */

var cityProfiles = require('./city-profiles');
var extract = require('./extract');
var ticketParser = require('./ticket-parser');
var poiDb = require('./poi-db');

// 7 个评价维度：key / 名称 / 默认权重 / 方向(正/负)
var DIMENSIONS = [
    { key: 'weather', name: '天气适宜度', weight: 0.18, dir: 1 },
    { key: 'cost', name: '成本可控度', weight: 0.20, dir: 1 },
    { key: 'time', name: '时间可行度', weight: 0.16, dir: 1 },
    { key: 'traffic', name: '交通与路况', weight: 0.12, dir: -1 },
    { key: 'preference', name: '偏好匹配度', weight: 0.18, dir: 1 },
    { key: 'richness', name: '体验丰富度', weight: 0.10, dir: 1 },
    { key: 'risk', name: '风险可控度', weight: 0.06, dir: 1 },
];

// 城市模板：每个城市给出 3 类玩法骨架（经典打卡 / 深度人文 / 轻松慢游）
var CITY_TEMPLATES = {
    '杭州': [
        { style: '经典打卡线', spots: ['西湖断桥', '灵隐飞来峰', '河坊街', '京杭大运河游船'], tags: ['拍照', '人文历史', '美食'] },
        { style: '深度人文线', spots: ['浙江省博物馆之江馆', '南宋德寿宫', '中国茶叶博物馆', '龙井村'], tags: ['人文历史', '放松慢游'] },
        { style: '轻松慢游线', spots: ['湖滨步行', '楼外楼午餐', '西湖环湖', '音乐喷泉'], tags: ['放松慢游', '美食'] },
    ],
    '成都': [
        { style: '经典打卡线', spots: ['大熊猫基地', '宽窄巷子', '锦里', '春熙路火锅'], tags: ['亲子', '美食'] },
        { style: '深度人文线', spots: ['武侯祠', '杜甫草堂', '文殊院', '人民公园喝茶'], tags: ['人文历史', '放松慢游'] },
        { style: '轻松慢游线', spots: ['鹤鸣茶社', '宽窄巷子慢逛', '微辣火锅', '太古里'], tags: ['放松慢游', '美食'] },
    ],
    '厦门': [
        { style: '经典打卡线', spots: ['鼓浪屿', '日光岩', '环岛路', '沙茶面'], tags: ['拍照', '美食'] },
        { style: '深度人文线', spots: ['南普陀寺', '厦门大学', '胡里山炮台'], tags: ['人文历史'] },
        { style: '轻松慢游线', spots: ['曾厝垵', '环岛路骑行', '海边日落'], tags: ['放松慢游', '拍照'] },
    ],
};

// 通用模板（无城市匹配时）
var GENERIC_TEMPLATES = [
    { style: '经典打卡线', spots: ['地标景点', '核心街区', '特色美食', '夜间活动'], tags: ['拍照', '美食'] },
    { style: '深度漫游线', spots: ['城市博物馆', '人文街区', '本地餐厅'], tags: ['人文历史'] },
    { style: '轻松慢游线', spots: ['公园散步', '咖啡茶馆', '自由活动'], tags: ['放松慢游'] },
];

/**
 * 硬约束过滤：返回 { pass: boolean, reason: string }。
 * 预算上限 / 时间冲突 / 极端天气 / 交通阻断 / 信息缺失。
 */
function hardFilter(ctx, candidate) {
    var c = ctx || {};
    // 信息缺失：目的地/日期/人数三者缺一，不生成最终结论
    if (!c.destination || !c.dates || !c.count) {
        return { pass: false, reason: '目的地 / 日期 / 人数缺失，请先补全要素' };
    }
    // 预算上限：若给出预算且候选估算明显超预算（>1.5 倍）且无低成本替代
    if (c.budget && candidate.estimate > c.budget * 1.5 && !candidate.hasLowCost) {
        return { pass: false, reason: '预估费用明显超出预算且无低成本替代' };
    }
    // 极端天气：不适宜户外且候选全为户外项目
    if (c.weatherLevel === 'low' && candidate.outdoorOnly) {
        return { pass: false, reason: '极端天气下该候选全为户外项目，需室内替代' };
    }
    // 交通阻断：候选中含被标记阻断的路段
    if (c.blockedSegments && c.blockedSegments.length && candidate.segments) {
        var blocked = candidate.segments.some(function (s) { return c.blockedSegments.indexOf(s) >= 0; });
        if (blocked) return { pass: false, reason: '候选依赖被阻断的路段' };
    }
    // 时间冲突：共同空闲覆盖率过低
    if (typeof c.freeCoverage === 'number' && c.freeCoverage < 0.3) {
        return { pass: false, reason: '成员共同空闲时段不足以覆盖关键节点' };
    }
    return { pass: true, reason: '' };
}

/**
 * 动态权重：根据偏好调整默认权重（归一化到总和 1）。
 */
function dynamicWeights(weights, preferences) {
    var w = Object.assign({}, weights || defaultWeights());
    var prefs = preferences || [];
    var bump = function (keys, factor) {
        keys.forEach(function (k) { if (w[k] !== undefined) w[k] = (w[k] || 0) * factor; });
    };
    var budgetSensitive = prefs.some(function (p) { return /预算|省钱|低成本|便宜/.test(p); });
    var family = prefs.some(function (p) { return /亲子|老人|带娃|携老/.test(p); });
    var sunnyPhoto = prefs.some(function (p) { return /拍照|出片|晴天/.test(p); });
    if (budgetSensitive) bump(['cost'], 1.6);
    if (family) { bump(['time'], 1.4); bump(['risk'], 1.5); }
    if (sunnyPhoto) { bump(['weather'], 1.4); bump(['richness'], 1.3); }
    // 归一化
    var total = 0;
    Object.keys(w).forEach(function (k) { total += w[k]; });
    if (total > 0) Object.keys(w).forEach(function (k) { w[k] = w[k] / total; });
    return w;
}

function defaultWeights() {
    var w = {};
    DIMENSIONS.forEach(function (d) { w[d.key] = d.weight; });
    return w;
}

/**
 * 评分模型：对单个候选按维度打分（0~100），返回明细与综合得分。
 * 综合得分 = Σ(正向维度×权重) − 路况风险扣分（traffic 为负向，直接用其分做扣减）。
 */
function scoreCandidate(candidate, ctx, weights) {
    var w = weights || defaultWeights();
    var prefs = ctx.preferences || [];
    var details = [];
    var raw = {};

    // 天气适宜度
    var weatherScore = ctx.weatherLevel === 'high' ? 90 : ctx.weatherLevel === 'mid' ? 70 : ctx.weatherLevel === 'low' ? 40 : 60;
    raw.weather = weatherScore;
    details.push(makeDetail('weather', weatherScore, w.weather, 1,
        ctx.weatherText || '天气数据待同步', '城市画像天气 / 缓存'));

    // 成本可控度：低于预算且命中最低价得分高
    var costScore = 60;
    if (candidate.estimate && ctx.budget) {
        var ratio = candidate.estimate / ctx.budget;
        costScore = ratio <= 1 ? 92 : ratio <= 1.3 ? 75 : 50;
    }
    // 「命中最低价」加分只在预算可控时生效，避免超预算方案靠低价条目虚增得分
    if (candidate.hasLowCost && costScore >= 75) costScore = Math.min(100, costScore + 8);
    raw.cost = costScore;
    details.push(makeDetail('cost', costScore, w.cost, 1,
        '估算 ¥' + (candidate.estimate || '--') + ' / 预算 ¥' + (ctx.budget || '--') + (candidate.hasLowCost ? ' · 命中最低价' : ''),
        '内置报价库·参考价'));

    // 时间可行度
    var timeScore = typeof ctx.freeCoverage === 'number' ? Math.round(ctx.freeCoverage * 100) : 70;
    if (candidate.hasBuffer) timeScore = Math.min(100, timeScore + 8);
    if (candidate.ticketOptimized) timeScore = Math.min(100, timeScore + 6);
    raw.time = timeScore;
    details.push(makeDetail('time', timeScore, w.time, 1,
        '共同空闲覆盖 ' + (typeof ctx.freeCoverage === 'number' ? Math.round(ctx.freeCoverage * 100) + '%' : '未录入')
        + (candidate.hasBuffer ? ' · 含缓冲' : '')
        + (candidate.ticketOptimized ? ' · 已按 ' + candidate.ticketCount + ' 段车票时段避让' : ''),
        '成员与时间 / 车票图片识别 / 人工录入'));

    // 交通与路况（负向：分值越高表示风险越大，作为扣分）
    var riskScore = (ctx.roadRisks || []).length * 18; // 每条路况风险扣 18
    raw.traffic = riskScore;
    details.push(makeDetail('traffic', riskScore, w.traffic, -1,
        (ctx.roadRisks || []).length ? ('记录 ' + ctx.roadRisks.length + ' 条路况风险') : '暂无路况风险记录',
        '变化应对结构化记录'));

    // 偏好匹配度
    var match = (candidate.tags || []).filter(function (t) { return prefs.some(function (p) { return p.indexOf(t) >= 0 || t.indexOf(p) >= 0; }); }).length;
    var prefScore = prefs.length ? Math.min(100, Math.round(40 + match / prefs.length * 60)) : 60;
    raw.preference = prefScore;
    details.push(makeDetail('preference', prefScore, w.preference, 1,
        '命中 ' + match + ' / ' + prefs.length + ' 项偏好', '抽取偏好 / 候选亮点'));

    // 体验丰富度
    var richnessScore = Math.min(100, 50 + (candidate.spots || []).length * 10 + (candidate.outdoorOnly ? 0 : 10));
    raw.richness = richnessScore;
    details.push(makeDetail('richness', richnessScore, w.richness, 1,
        (candidate.spots || []).length + ' 个活动点' + (candidate.outdoorOnly ? ' · 全户外' : ' · 室内外搭配'), '真实场所库 + 城市模板'));

    // 风险可控度（是否有备选）
    var riskCtrl = candidate.backup ? 88 : 55;
    raw.risk = riskCtrl;
    details.push(makeDetail('risk', riskCtrl, w.risk, 1,
        candidate.backup ? '提供备选动作' : '未提供备选，建议补充', '候选方案备选'));

    // 综合得分：正向加权求和 − 负向加权扣分
    var total = 0;
    details.forEach(function (d) {
        total += d.dir > 0 ? (d.value * d.weight) : -(d.value * d.weight);
    });
    total = Math.max(0, Math.min(100, Math.round(total)));

    return { total: total, details: details, weights: w };
}

function makeDetail(key, value, weight, dir, reason, source) {
    var name = key;
    DIMENSIONS.forEach(function (d) { if (d.key === key) name = d.name; });
    return {
        key: key, name: name, value: value, weight: Math.round(weight * 100) / 100,
        dir: dir, reason: reason, source: source,
    };
}

/**
 * 由真实场所数据构造城市玩法骨架：
 * 未内置模板的城市不再输出「地标景点 / 特色美食」这类泛化词，而是直接用
 * 偏好命中的景点 + 目的地推荐景点作为候选路线标题。
 */
function buildTemplatesFromPois(poiResult) {
    var rec = (poiResult && poiResult.recommendedSpots && poiResult.recommendedSpots.length)
        ? poiResult.recommendedSpots
        : ((poiResult && poiResult.spots) || []);
    if (!rec.length) return GENERIC_TEMPLATES;
    var names = function (arr) { return arr.map(function (p) { return p.name; }); };
    var hist = rec.filter(function (p) { return p.type === '历史类'; });
    var cult = rec.filter(function (p) { return p.type === '人文类' || p.type === '其他'; });
    var nature = rec.filter(function (p) { return p.type === '自然景观'; });
    var t1 = rec.slice(0, 3);
    var t2 = hist.concat(cult).slice(0, 3);
    var t3 = nature.concat(cult).slice(0, 3);
    return [
        { style: '经典打卡线', spots: names(t1.length >= 2 ? t1 : rec.slice(0, 2)), tags: ['拍照', '美食'] },
        { style: '深度人文线', spots: names(t2.length >= 2 ? t2 : rec.slice(0, 2)), tags: ['人文历史'] },
        { style: '自然慢游线', spots: names(t3.length >= 2 ? t3 : rec.slice(0, 2)), tags: ['放松慢游', '自然景观'] },
    ];
}

/**
 * 候选方案生成：城市模板（3 类，缺失时由真实场所库构造）+ 通用模板兜底，最多 3 个。
 * 每个候选含：名称/适用场景/目的地/日期/交通/预算估算/亮点与偏好对应/
 *   优缺点与风险/按天时间轴（真实景点+美食门店+缓冲）/费用构成/备选动作/评分明细。
 */
function generateCandidates(ctx) {
    var c = ctx || {};
    // 偏好落地：优先用前端异步检索（可实时 POI）的结果；未传时本地内置场所库兜底
    var poiResult = c.poiResult || poiDb.searchPreference(c.destination, c.prefData || c.preferenceText, c.origin);
    var foodPois = (poiResult && poiResult.foods) || [];
    var spotPois = (poiResult && poiResult.spots) || [];
    var recSpots = (poiResult && poiResult.recommendedSpots) || [];
    var pois = (poiResult && poiResult.list) || [];
    var templates = CITY_TEMPLATES[c.destination] || buildTemplatesFromPois(poiResult);
    var profile = c.cityProfile || cityProfiles.buildProfile(c.destination, c.weather || {}, {
        fx: c.fx, timeWindows: c.timeWindows, roadRisks: c.roadRisks,
    });
    var weights = dynamicWeights(c.weights, c.preferences);
    // 偏好标签：把用户选的美食/景点类型映射到「偏好亮点」标签
    var query = (poiResult && poiResult.query) || {};
    var prefTags = [];
    if (foodPois.length) prefTags.push('美食');
    (query.spotTypes || []).forEach(function (t) { prefTags.push(t); });
    if (query.otherMode === 'recommend' && (query.spotTypes || []).indexOf('其他') >= 0) prefTags.push('当地热门');
    if (query.other && query.otherMode === 'input') prefTags.push(query.other);

    // 候选日程序列的权重：有真实场所时优先使用真实景点/美食
    var candidates = [];
    templates.slice(0, 3).forEach(function (tpl, idx) {
        // 估算预算：按人数 × 活动点人均（取参考报价均值，无报价城市按 100 参考）
        var quotes = profile.quotes || [];
        var avg = quotes.length
            ? Math.round(quotes.reduce(function (s, q) { return s + (q.cny || 0); }, 0) / quotes.length)
            : 100;
        var estimate = Math.round(avg * (c.count || 2) * ((tpl.spots || []).length / 3));
        var tags = [];
        (tpl.tags || []).concat(prefTags).forEach(function (t) { if (tags.indexOf(t) === -1) tags.push(t); });
        var candidate = {
            id: 'cand-' + Date.now() + '-' + idx,
            name: (c.destination || '目的地') + ' · ' + tpl.style,
            scene: idx === 0 ? '首次到访 · 想一次看全' : idx === 1 ? '偏好人文 · 希望深入' : '轻松休闲 · 不赶时间',
            destination: c.destination || '',
            dates: c.datesLabel || c.dates || '',
            dateStart: c.dateStart || '',
            dateEnd: c.dateEnd || '',
            startTime: c.startTime || '',
            endTime: c.endTime || '',
            transport: c.transport || '',
            count: c.count || 0,
            estimate: estimate,
            tags: tags,
            spots: tpl.spots || [],
            days: buildDays({
                spots: tpl.spots || [],
                dates: c.dates,
                weatherLevel: c.weatherLevel,
                startTime: c.startTime,
                endTime: c.endTime,
                foodPois: foodPois,
                spotPois: spotPois,
                recommendedSpots: recSpots,
                tickets: c.transportTickets,
                destination: c.destination,
                variant: idx,
            }),
            preferencePois: pois,                 // 具体门店/场所明细（扁平，供地图标记）
            poiMarkerCount: pois.filter(function (p) { return p.lat && p.lon; }).length,
            poiGroups: (poiResult && poiResult.groups) || [], // 按美食 / 景点分组的落地结果
            poiNote: (poiResult && poiResult.note) || '',
            ticketOptimized: !!(c.transportTickets && c.transportTickets.length),
            ticketCount: (c.transportTickets || []).length,
            poiSource: (poiResult && poiResult.source) || '',
            poiLive: !!(poiResult && poiResult.live),
            poiOriginOk: !!(poiResult && poiResult.originOk),   // 场所是否带「距当前位置」（需真实定位）
            poiFallbackText: (poiResult && poiResult.fallbackText) || '',
            pros: idx === 0 ? ['覆盖主要地标', '动线成熟'] : idx === 1 ? '人文线索强' : '节奏轻松',
            cons: idx === 0 ? '人流较多' : idx === 1 ? '需提前预约' : '打卡点较少',
            backup: (tpl.spots || []).length > 2 ? '雨天改为室内展馆 + 室内茶席' : '',
            hasLowCost: quotes.some(function (q) { return q.isLowest; }),
            hasBuffer: true,
            outdoorOnly: c.weatherLevel === 'low' && idx === 0 && !(tpl.tags || []).some(function (t) { return /人文|慢游/.test(t); }),
            segments: tpl.spots || [],
            source: 'AI 助手生成',
            snapshot: {
                destination: c.destination, dates: c.dates, budget: c.budget,
                count: c.count, preferences: c.preferences, preferenceText: c.preferenceText,
                poiSource: (poiResult && poiResult.source) || '',
            },
            minPrice: quotes.length ? Math.min.apply(null, quotes.map(function (q) { return q.cny; })) : null,
        };
        var filter = hardFilter(c, candidate);
        candidate.filterPass = filter.pass;
        candidate.filterReason = filter.reason;
        var sc = scoreCandidate(candidate, c, weights);
        candidate.score = sc.total;
        candidate.scoreDetails = sc.details;
        candidate.weights = sc.weights;
        candidates.push(candidate);
    });

    // 过滤不通过的候选仍保留（供解释「为何不可行」），但排序靠后并标记
    candidates.sort(function (a, b) {
        if (a.filterPass !== b.filterPass) return a.filterPass ? -1 : 1;
        return b.score - a.score;
    });
    var sourceText = (poiResult && poiResult.source) || '真实场所库';
    return {
        candidates: candidates.slice(0, 3),
        weights: weights,
        generatedAt: new Date().toISOString(),
        dataBoundary: '报价为内置参考价（非实时成交价）；天气来自城市画像缓存，界面需标注来源；' +
            (pois.length ? ('偏好场所按「' + sourceText + '」给出具体名称与地址，营业状态、票价与人均以现场为准；') : '') +
            (c.transportTickets && c.transportTickets.length ? '车票信息来自图片识别或手动校对，车次与时刻请以官方票据为准，时间轴已按乘车时段避让；' : '') +
            '本地规则生成，可逐项修正。',
    };
}

/** 把 HH:mm 转为当天分钟数 */
function toMinutes(hhmm) {
    var m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return -1;
    var h = Number(m[1]);
    var min = Number(m[2]);
    if (h > 23 || min > 59) return -1;
    return h * 60 + min;
}

/** 把分钟数格式化为 HH:mm（按 5 分钟取整） */
function fromMinutes(total) {
    var m = Math.max(0, Math.min(23 * 60 + 59, Math.round(total / 5) * 5));
    return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
}

/**
 * 根据起止时段与当日活动数量生成时间点。
 * - 用户填写了每日起止时间：在区间内均匀分布 n 个时间点；
 * - 未填写（或区间过短）：使用内置的 1~6 个时段模板。
 */
function buildSlots(startTime, endTime, count) {
    var n = Math.max(1, Math.min(6, count || 4));
    var a = toMinutes(startTime);
    var b = toMinutes(endTime);
    if (a >= 0 && b >= 0 && b - a >= 120) {
        if (n === 1) return [fromMinutes(a)];
        var out = [];
        var span = b - a;
        for (var i = 0; i < n; i += 1) out.push(fromMinutes(a + span * i / (n - 1)));
        return out;
    }
    var preset = {
        1: ['10:00'],
        2: ['10:00', '15:00'],
        3: ['09:30', '13:30', '18:00'],
        4: ['09:30', '13:30', '16:00', '19:00'],
        5: ['09:30', '11:45', '14:30', '17:00', '19:30'],
        6: ['09:00', '11:30', '13:30', '16:00', '18:00', '20:00'],
    };
    return preset[n] || preset[5];
}

/** 按时段判断上午/下午/晚上 */
function periodOf(time) {
    var m = toMinutes(time);
    if (m < 0) return '上午';
    return m < 12 * 60 ? '上午' : (m < 18 * 60 ? '下午' : '晚上');
}

/**
 * 根据车票时间窗口调整当日可用游玩时段：
 * - 到达后（noTourBefore 之后）才可开始游玩；发车前（noTourAfter 之前）必须结束游玩；
 * - 可用时长不足 90 分钟时，当天不安排游玩，仅保留交通条目；
 * - 可用时段被压缩时，把活动点重新均匀分配到可用区间，避免全挤在乘车时段。
 */
function adjustSlotsForWindow(slots, win, count) {
    // 无车票时间窗约束：按用户起止时间生成的时段原样使用（不压缩晚间）
    if (!win || (!win.noTourBefore && !win.noTourAfter)) return slots;
    var before = win && win.noTourBefore ? toMinutes(win.noTourBefore) : -1;
    var after = win && win.noTourAfter ? toMinutes(win.noTourAfter) : -1;
    var baseStart = toMinutes(slots[0]) >= 0 ? toMinutes(slots[0]) : 9 * 60;
    var minStart = before >= 0 ? before : baseStart;
    var maxEnd = after >= 0 ? after : 20 * 60 + 45;
    if (maxEnd - minStart < 90) return [];
    var n = Math.min(Math.max(count || slots.length, 1), 6);
    var kept = slots.filter(function (t) {
        var m = toMinutes(t);
        return m >= minStart && m <= maxEnd;
    });
    if (kept.length >= n) return kept;
    // 原时段大部分被占用：在可用区间内按活动数均匀分布，避免多个活动挤在同一时段
    var span = maxEnd - minStart;
    var out = [];
    for (var i = 0; i < n; i += 1) {
        out.push(fromMinutes(minStart + span * (i + 0.25) / n));
    }
    return out;
}

/** 保证同一天时间轴条目时间互不重复（供 WXML wx:key="time" 使用） */
function dedupeTimes(items) {
    for (var i = 1; i < items.length; i += 1) {
        var prev = toMinutes(items[i - 1].time);
        var cur = toMinutes(items[i].time);
        if (prev >= 0 && cur >= 0 && cur <= prev) {
            items[i].time = fromMinutes(Math.min(23 * 60 + 55, prev + 5));
        }
    }
    return items;
}

/** 数组轮换：把前 shift 个元素移到末尾（用于多日行程轮换场所，避免每天重复） */
function rotate(arr, shift) {
    var list = arr || [];
    if (!list.length) return [];
    var k = ((shift % list.length) + list.length) % list.length;
    return list.slice(k).concat(list.slice(0, k));
}

/** 按名称去重（保留首次出现） */
function dedupeByName(list) {
    var seen = {};
    var out = [];
    (list || []).forEach(function (p) {
        if (!p || !p.name || seen[p.name]) return;
        seen[p.name] = true;
        out.push(p);
    });
    return out;
}

/**
 * 构造某一天的活动序列：
 *   上午景点 → 午间美食 → 下午景点 → 晚间美食（按真实场所库交替）
 * 真实场所不足 4 个时，用模板景点标题补齐；多日行程按天轮换，避免每天同一家店。
 */
function buildDaySequence(templateSpots, spotPois, recSpots, foodPois, dayIdx, variant) {
    var seq = [];
    var used = {};
    var addPoi = function (p, kind) {
        if (!p) return;
        var key = kind + '|' + p.name;
        if (used[key]) return;
        used[key] = true;
        seq.push({ title: p.name, poi: p, kind: kind, isPoi: true });
    };
    var addTitle = function (t) {
        if (!t) return;
        if (seq.some(function (s) { return s.title === t; })) return;
        used['t|' + t] = true;
        seq.push({ title: t, kind: 'title' });
    };
    var spotPool = dedupeByName((spotPois || []).concat(recSpots || []));
    var foodPool = dedupeByName(foodPois || []);
    if (spotPool.length || foodPool.length) {
        var v = variant || 0;
        var sp = spotPool.length ? rotate(spotPool, dayIdx * 2 + v).slice(0, 2) : [];
        var fp = foodPool.length ? rotate(foodPool, dayIdx + v).slice(0, 2) : [];
        // 交替顺序：景点 → 美食 → 景点 → 美食
        [sp[0], fp[0], sp[1], fp[1]].forEach(function (it) {
            if (!it) return;
            var isFood = foodPool.indexOf(it) >= 0 && spotPool.indexOf(it) < 0;
            addPoi(it, isFood ? 'food' : 'spot');
        });
        // 真实 POI 不足 4 个时，用模板景点名补齐（如仅选美食时补上景点）
        for (var i = 0; i < (templateSpots || []).length && seq.length < 4; i += 1) addTitle(templateSpots[i]);
    } else {
        (templateSpots || []).forEach(function (t) { addTitle(t); });
    }
    return seq;
}

/**
 * 把活动点铺到按天时间轴（上午/下午/晚上 + 缓冲）。
 * - 每天按「景点 → 美食」交替安排真实场所，并带出地址与坐标供地图联动；
 * - 日期区间自动展开为逐日；
 * - 有车票/机票时按乘车时段避让，并插入「交通 · 车次」与「抵达」条目。
 */
function buildDays(opts) {
    var o = opts || {};
    var spots = o.spots || [];
    var dates = o.dates;
    var weatherLevel = o.weatherLevel;
    var spotPois = o.spotPois || [];
    var recSpots = o.recommendedSpots || [];
    var foodPois = o.foodPois || [];
    var tickets = o.tickets;
    var destination = o.destination;
    var range = extract.parseDateRange(dates);
    // 逐日展开的日期串直接用完整日期列表；起止区间则展开为连续每一天
    var parts = (range && Array.isArray(range.list) && range.list.length > 2 &&
        range.list.every(function (x) { return /^\d{4}-\d{2}-\d{2}$/.test(x); }))
        ? range.list
        : (range ? extract.expandDates(range.start, range.end)
            : String(dates || '').split('~').map(function (s) { return s.trim(); }).filter(Boolean));
    var dayCount = parts.length || 1;
    var windows = ticketParser.buildTicketWindows(tickets, parts, destination);
    var days = [];
    for (var d = 0; d < dayCount; d += 1) {
        var date = parts[d] || ('Day ' + (d + 1));
        var win = windows[date] || { depart: [], arrive: [], noTourBefore: '', noTourAfter: '', optimized: false };
        var sequence = buildDaySequence(spots, spotPois, recSpots, foodPois, d, o.variant);
        var daySlots = adjustSlotsForWindow(buildSlots(o.startTime, o.endTime, sequence.length), win, sequence.length);
        var items = [];
        for (var i = 0; i < sequence.length && daySlots.length; i += 1) {
            var t = daySlots[i % daySlots.length];
            var isPoi = !!sequence[i].isPoi;
            var item = {
                time: t,
                title: sequence[i].title,
                period: periodOf(t),
                kind: sequence[i].kind || 'title',
                // 极端天气只把「模板占位活动」标记为受影响；真实室内场所/门店不标
                affected: weatherLevel === 'low' && !isPoi && i >= 2,
                buffer: win.optimized ? '已按车票时间避让乘车时段' : (sequence[i].kind === 'food' ? '用餐时段 · 邻近安排' : '预留 30 分钟转场'),
            };
            if (sequence[i].poi) item.poi = sequence[i].poi;
            items.push(item);
        }
        // 插入交通与抵达条目（按时间排序后在时间轴中真实呈现）
        win.arrive.concat(win.depart).forEach(function (tr) {
            items.push({
                time: tr.time,
                title: tr.title,
                period: periodOf(tr.time),
                isTicket: true,
                kind: 'ticket',
                ticket: tr.ticket,
                buffer: tr.buffer,
                affected: false,
            });
        });
        items.sort(function (a, b) { return toMinutes(a.time) - toMinutes(b.time); });
        dedupeTimes(items);
        days.push({
            date: date,
            label: 'Day ' + (d + 1),
            items: items,
            ticketOptimized: win.optimized,
        });
    }
    return days;
}

/** 用户修正候选字段后，重新计算得分并标记为「用户修正后生成」 */
function reviseCandidate(candidate, patch, ctx) {
    var updated = Object.assign({}, candidate, patch || {});
    var sc = scoreCandidate(updated, ctx || {}, candidate.weights);
    updated.score = sc.total;
    updated.scoreDetails = sc.details;
    updated.source = '用户修正后生成';
    return updated;
}

module.exports = {
    DIMENSIONS,
    generateCandidates,
    scoreCandidate,
    reviseCandidate,
    hardFilter,
    dynamicWeights,
    defaultWeights,
    CITY_TEMPLATES,
};
