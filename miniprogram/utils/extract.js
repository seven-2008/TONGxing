/**
 * 要素抽取（智能分析层，纯本地规则实现）
 * ============================================================
 * 对应《同行软件设计方案》四（一）输入要素 / 三（二）核心处理流程第 2 步。
 * 从用户主动分享的文本中抽取结构化字段：
 *   目的地 / 日期 / 预算 / 人数 / 交通 / 偏好 / 约束
 * 每个字段带 source（来源引用）与 conf（置信度），用户可逐项修正。
 *
 * 真实能力边界：本模块是本地规则抽取（确定性、可解释、可离线），
 * 不调用在线大模型。若未来接入云端 LLM，可替换 extract() 内部实现，
 * 但必须保持返回结构 { key, value, conf, source, editable } 不变。
 *
 * 依赖：无。
 */

/** 从一段文本中抽取字段列表；输入为灵感数组 [{text,from,...}] */
function extractAll(inspirations) {
    var rows = (inspirations || []).filter(function (i) { return i && i.text; });
    var text = rows.map(function (i) { return i.text; }).join('\n');
    var out = [];

    // —— 目的地：命中已知城市关键词 ——
    var cityMap = {
        '杭州': ['杭州', '西湖', '灵隐', '之江馆', '断桥', '龙井'],
        '成都': ['成都', '熊猫基地', '宽窄巷子', '春熙路', '锦里'],
        '厦门': ['厦门', '鼓浪屿', '环岛路', '曾厝垵'],
        '苏州': ['苏州', '拙政园', '平江路'],
        '南京': ['南京', '博物院', '老门东'],
        '莫干山': ['莫干山'],
        '北京': ['北京', '故宫', '长城'],
        '上海': ['上海', '外滩', '迪士尼'],
    };
    var hitCity = '';
    Object.keys(cityMap).forEach(function (city) {
        if (hitCity) return;
        if (cityMap[city].some(function (kw) { return text.indexOf(kw) >= 0; })) hitCity = city;
    });
    out.push(field('地点', hitCity || '', hitCity ? 0.93 : 0.3,
        hitCity ? '灵感文本关键词命中' : '未识别，请手动填写', true));

    // —— 日期：匹配 YYYY-MM-DD / M月D日 / MM.DD ——
    var dateRe = /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})|(\d{1,2})月(\d{1,2})日/g;
    var dates = [];
    var m;
    while ((m = dateRe.exec(text)) !== null) {
        if (m[1]) dates.push(m[1] + '-' + pad(m[2]) + '-' + pad(m[3]));
        else dates.push('-' + pad(m[4]) + '-' + pad(m[5]));
    }
    dates = uniq(dates).slice(0, 4);
    out.push(field('时间', dates.join(' ~ '), dates.length ? 0.92 : 0.3,
        dates.length ? '灵感文本日期抽取' : '未识别，请手动填写', true));

    // —— 预算：匹配 ¥数字 / 预算数字 / 数字元 ——
    var budgetRe = /(?:预算|人均|不超过|控制在)\s*¥?\s*(\d{3,6})|¥\s*(\d{3,6})|(\d{3,6})\s*元/g;
    var budgets = [];
    while ((m = budgetRe.exec(text)) !== null) {
        budgets.push(Number(m[1] || m[2] || m[3]));
    }
    var budget = budgets.length ? Math.max.apply(null, budgets) : 0;
    out.push(field('预算', budget ? ('约 ¥' + budget) : '', budget ? 0.78 : 0.3,
        budget ? '灵感文本金额抽取（取最大值）' : '未识别，请手动填写', true));

    // —— 人数：匹配 N人 / N位 ——
    var countRe = /(\d{1,2})\s*[人位]/g;
    var counts = [];
    while ((m = countRe.exec(text)) !== null) counts.push(Number(m[1]));
    var maxCount = counts.length ? Math.max.apply(null, counts) : 0;
    out.push(field('人数', maxCount ? (maxCount + ' 人') : '', maxCount ? 0.88 : 0.3,
        maxCount ? '灵感文本人数抽取' : '未识别，请手动填写', true));

    // —— 交通：匹配 G/D 车次、航班、到站时间 ——
    var trainRe = /([GDC]\d{2,4})|(\d{1,2}:\d{2})\s*(?:到站|到达|发车|出发)/g;
    var transports = [];
    while ((m = trainRe.exec(text)) !== null) {
        transports.push(m[1] || m[2]);
    }
    transports = uniq(transports).slice(0, 3);
    out.push(field('交通', transports.join(' · '), transports.length ? 0.9 : 0.3,
        transports.length ? '灵感文本车次/时间抽取' : '未识别，请手动填写', true));

    // —— 偏好：关键词匹配 ——
    var prefKeywords = {
        '拍照': ['拍照', '摄影', '出片', '打卡'],
        '美食': ['美食', '吃', '杭帮菜', '火锅', '小吃', '餐厅'],
        '人文历史': ['博物馆', '历史', '人文', '古迹', '寺'],
        '放松慢游': ['慢', '轻松', '不赶', '放松', '散步'],
        '户外徒步': ['徒步', '骑行', '爬山', '登山'],
        '亲子': ['亲子', '小孩', '儿童', '带娃'],
        '早起避峰': ['早到', '避峰', '早起', '提前预约'],
    };
    var prefs = [];
    Object.keys(prefKeywords).forEach(function (pref) {
        if (prefKeywords[pref].some(function (kw) { return text.indexOf(kw) >= 0; })) prefs.push(pref);
    });
    out.push(field('偏好', prefs.join(' · '), prefs.length ? 0.85 : 0.3,
        prefs.length ? '灵感文本偏好关键词命中' : '未识别，请手动填写', true));

    // —— 约束：闭馆/预约/天气/封路 ——
    var constraints = [];
    if (/闭馆|周一闭/.test(text)) constraints.push('场馆闭馆日冲突');
    if (/预约|提前订/.test(text)) constraints.push('需提前预约');
    if (/雨|大风|降温|雷暴/.test(text)) constraints.push('天气影响户外');
    if (/封路|延误|拥堵/.test(text)) constraints.push('路况风险');
    out.push(field('约束', constraints.join(' · '), constraints.length ? 0.86 : 0.3,
        constraints.length ? '灵感文本约束关键词命中' : '未识别，请手动填写', true));

    return out;
}

function field(key, value, conf, source, editable) {
    return { key: key, value: value || '', conf: conf, source: source, editable: !!editable };
}

function pad(n) { return String(n).padStart(2, '0'); }
function uniq(arr) { return arr.filter(function (x, i) { return arr.indexOf(x) === i; }); }

/** 把字段列表转成方案生成引擎需要的约束对象 */
function toConstraints(fields) {
    var obj = {};
    (fields || []).forEach(function (f) {
        var v = String(f.value || '').trim();
        if (f.key === '地点') obj.destination = v;
        if (f.key === '时间') obj.dates = v;
        if (f.key === '预算') {
            var m = v.match(/\d+/);
            obj.budget = m ? Number(m[0]) : 0;
        }
        if (f.key === '人数') {
            var c = v.match(/\d+/);
            obj.count = c ? Number(c[0]) : 0;
        }
        if (f.key === '交通') obj.transport = v;
        if (f.key === '偏好') obj.preferences = v.split(/\s*[·,，]\s*/).filter(Boolean);
        if (f.key === '约束') obj.constraints = v.split(/\s*[·,，]\s*/).filter(Boolean);
    });
    return obj;
}

module.exports = { extractAll, toConstraints };
