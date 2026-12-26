/**
 * 交通票据解析与时间窗口计算（离线可用，零依赖）
 * ============================================================
 * 作用：把车票 / 机票 / 行程单的 OCR 文本或用户手动校对文本，解析成结构化交通信息，
 *       并据此计算「乘车前后不可安排游玩」的时间窗口，供 plan-engine.js 优化每日时间轴。
 *
 * 支持票据：
 *   - 铁路电子客票：G/D/C/Z/T/K 车次、出发/到达站、开车/到达时间、票价、座位
 *   - 航班行程单：两字航司码 + 航班号、出发/到达机场、起降时间
 *   - 公路客票 / 网约车行程单：站点、时间、金额
 *
 * 设计原则（与项目一致）：
 *   - ES5 写法（var / function），与 city-profiles.js / extract.js 保持一致；
 *   - 识别结果只作规划辅助，不冒充官方票据，界面需提示「以官方票据为准」；
 *   - 解析失败时返回空数组，由前端引导手动校对，不编造车次与时间。
 *
 * 调用方：pages/plan/plan.js（解析 OCR 文本）、utils/plan-engine.js（计算时间窗口）。
 */

/** 常见航司两字码（用于区分航班号与普通大写编号） */
var AIRLINE_CODES = 'CA MU CZ HU ZH MF FM SC 3U 9C GS GJ JD KN KY EU HO QF NH JL KE SQ'.split(' ');

/** 把 12-28 / 12月28日 / 2026年12月28日 归一为 YYYY-MM-DD */
function normalizeDate(text, baseYear) {
    var s = String(text || '').trim();
    var y = baseYear || new Date().getFullYear();
    var m = s.match(/(20\d{2})\s*[-/年.]\s*(\d{1,2})\s*[-/月.]\s*(\d{1,2})/);
    if (m) return pad4(m[1]) + '-' + pad2(m[2]) + '-' + pad2(m[3]);
    m = s.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*日?/);
    if (m) return y + '-' + pad2(m[1]) + '-' + pad2(m[2]);
    m = s.match(/(20\d{2})(\d{2})(\d{2})/);
    if (m) return m[1] + '-' + m[2] + '-' + m[3];
    return '';
}

function pad2(n) {
    var v = Number(n);
    return (v < 10 ? '0' : '') + v;
}

function pad4(n) {
    return String(n);
}

/** 把 HH:mm 转为分钟数，非法返回 -1 */
function toMinutes(hhmm) {
    var m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return -1;
    var h = Number(m[1]);
    var min = Number(m[2]);
    if (h > 23 || min > 59) return -1;
    return h * 60 + min;
}

/** 分钟数转 HH:mm（按 5 分钟取整，便于排程） */
function fromMinutes(total) {
    var m = Math.max(0, Math.min(23 * 60 + 59, Math.round(total / 5) * 5));
    return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
}

/** 日期加天数，返回 YYYY-MM-DD */
function addDays(dateStr, delta) {
    var m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return '';
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    d.setDate(d.getDate() + (Number(delta) || 0));
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

/** 剥离票据字段标签（如「出发站或出发机场：」），只保留冒号后的值 */
function stripLabel(line) {
    return String(line || '').trim()
        .replace(/^(?:出发站或出发机场|到达站或到达机场|出发站|到达站|始发站|终点站|出发地|目的地|出发日期|出发时间|到达时间|开车时间|到达日期|车次或航班号|票据类型|座位或舱位|票价|金额|合计|实付)\s*[:：]\s*/, '')
        .trim();
}

/** 校验站名：纯中文站/机场名，不含标签词与分隔符 */
function validStation(s) {
    var v = String(s || '').trim();
    if (!v || v.length < 2 || v.length > 12) return '';
    if (/[或及与和到至出票类型号票价金额时间日期座位舱次航班]/i.test(v)) return '';
    if (!/^[一-龥]{2,12}$/.test(v)) return '';
    return v;
}

/** 从一行文本中提取站名/机场名（优先「A→B」「A-B」「A至B」结构） */
function extractRoute(line) {
    var s = stripLabel(line);
    if (!s || /[:：]/.test(s)) return { from: '', to: '' };
    // 常见格式：杭州东 -> 厦门北 / 杭州东—厦门北 / 杭州东至厦门北 / 杭州东 到 厦门北
    var m = s.match(/^([一-龥]{2,10}(?:东|西|南|北|站|机场)?)\s*(?:→|->|—|－|-|至|到|开往|前往)\s*([一-龥]{2,10}(?:东|西|南|北|站|机场)?)$/);
    if (m) {
        var f = validStation(m[1]);
        var t = validStation(m[2]);
        if (f || t) return { from: f, to: t };
    }
    // 12306 电子客票常见格式：「出发站：杭州东」「到达站：厦门北」分列
    var f2 = s.match(/(?:出发站|始发站|出发地|From)\s*[:：]?\s*([一-龥]{2,10}(?:站|机场|东|西|南|北)?)/i);
    var t2 = s.match(/(?:到达站|终点站|目的地|To)\s*[:：]?\s*([一-龥]{2,10}(?:站|机场|东|西|南|北)?)/i);
    if (f2 || t2) return { from: f2 ? validStation(f2[1]) : '', to: t2 ? validStation(t2[1]) : '' };
    return { from: '', to: '' };
}

/** 从文本中挑出车次或航班号 */
function extractCode(text) {
    var s = String(text || '').toUpperCase();
    // 铁路车次：G1234 / D2281 / C205 / Z86 / T32 / K118
    var train = s.match(/\b([GDCZTK]\d{1,4})\b/);
    if (train) return { code: train[1], type: '铁路' };
    // 航班号：两字航司码 + 3~4 位数字
    var flight = s.match(/\b([A-Z]{2}\d{3,4})\b/);
    if (flight && AIRLINE_CODES.indexOf(flight[1].slice(0, 2)) >= 0) {
        return { code: flight[1], type: '航班' };
    }
    return { code: '', type: '' };
}

/**
 * 解析单张票据 OCR 文本。
 * @param {string} text OCR 识别出的文本或用户手动校对文本
 * @param {object} options { baseYear, defaultDate }
 * @returns {object|null} 结构化票据；无有效信息时返回 null
 */
function parseTicketText(text, options) {
    var raw = String(text || '').trim();
    if (!raw) return null;
    var opt = options || {};
    var baseYear = opt.baseYear || new Date().getFullYear();
    var lines = raw.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);

    // 日期：优先完整年月日，其次月日
    var dateMatch = raw.match(/(20\d{2})\s*[-/年.]\s*(\d{1,2})\s*[-/月.]\s*(\d{1,2})/);
    var date = dateMatch ? (dateMatch[1] + '-' + pad2(dateMatch[2]) + '-' + pad2(dateMatch[3])) : '';
    if (!date) {
        var shortDate = raw.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*日?/);
        if (shortDate) date = baseYear + '-' + pad2(shortDate[1]) + '-' + pad2(shortDate[2]);
    }
    if (!date) date = normalizeDate(opt.defaultDate || '', baseYear);

    // 时间：按出现顺序收集，前为出发、后为到达
    var times = [];
    var timeRe = /(\d{1,2}):(\d{2})/g;
    var tm;
    while ((tm = timeRe.exec(raw)) !== null) {
        var hhmm = pad2(tm[1]) + ':' + tm[2];
        if (toMinutes(hhmm) >= 0 && times.indexOf(hhmm) < 0) times.push(hhmm);
    }
    // 排除明显不是车次时间的时刻（如出票时间伴随「出票/订单/支付」字样）
    var departTime = times[0] || '';
    var arriveTime = times.length > 1 ? times[1] : '';
    for (var i = 0; i < lines.length; i += 1) {
        if (/(开车时间|出发时间|起飞时间|发车时间|乘车站)/.test(lines[i])) {
            var dt = lines[i].match(/(\d{1,2}):(\d{2})/);
            if (dt) { departTime = pad2(dt[1]) + ':' + dt[2]; break; }
        }
    }
    for (var j = 0; j < lines.length; j += 1) {
        if (/(到达时间|抵达时间|降落时间|终到时间)/.test(lines[j])) {
            var at = lines[j].match(/(\d{1,2}):(\d{2})/);
            if (at) { arriveTime = pad2(at[1]) + ':' + at[2]; break; }
        }
    }

    // 站点：优先有明确车次的那一行，其次全篇逐行找
    var codeInfo = extractCode(raw);
    var route = { from: '', to: '' };
    for (var k = 0; k < lines.length; k += 1) {
        // 标签独立行，如「出发站或出发机场：杭州东」
        if (/^出发站或出发机场\s*[:：]/.test(lines[k])) { route.from = validStation(stripLabel(lines[k])) || route.from; continue; }
        if (/^到达站或到达机场\s*[:：]/.test(lines[k])) { route.to = validStation(stripLabel(lines[k])) || route.to; continue; }
        var r = extractRoute(lines[k]);
        if (r.from && r.to) { route = r; break; }
        if (!route.from && r.from) route.from = r.from;
        if (!route.to && r.to) route.to = r.to;
    }
    // 独立站名行（如 12306 电子客票的「杭州东 厦门北」或分列）
    if (!route.from || !route.to) {
        var stations = [];
        lines.forEach(function (line) {
            var parts = stripLabel(line).split(/\s+/);
            parts.forEach(function (token) {
                var v = validStation(token);
                if (v && /(?:东|西|南|北|站|机场)$/.test(v) && stations.indexOf(v) < 0) stations.push(v);
            });
        });
        if (!route.from && stations[0]) route.from = stations[0];
        if (!route.to && stations[1]) route.to = stations[1];
    }

    // 票价：优先「票价/金额/合计」后的数字
    var price = null;
    var priceLine = '';
    lines.forEach(function (line) {
        if (/(票价|金额|合计|实付|￥|¥|元)/.test(line) && !priceLine) priceLine = line;
    });
    var pm = (priceLine || raw).match(/(?:票价|金额|合计|实付|￥|¥)\s*[:：]?\s*(\d+(?:\.\d{1,2})?)/);
    if (pm) price = Number(pm[1]);
    if (price === null && priceLine) {
        var pm2 = priceLine.match(/(\d+(?:\.\d{1,2})?)\s*元/);
        if (pm2) price = Number(pm2[1]);
    }

    // 座位：如「05车 12A号」「二等座」「经济舱」
    var seat = '';
    var sm = raw.match(/(\d{2}\s*车\s*\d{1,2}[A-F]?\s*号|二等座|一等座|商务座|硬卧|硬座|经济舱|公务舱|头等舱)/);
    if (sm) seat = sm[1].replace(/\s+/g, ' ');

    // 类型兜底：无车次/航班号时按站点关键词推断
    var type = codeInfo.type;
    if (!type) {
        if (/机场|航班|登机|CAAC|Airport/i.test(raw)) type = '航班';
        else if (/站|铁路|高铁|动车|12306|车次/.test(raw)) type = '铁路';
        else if (/客运|大巴|汽车站/.test(raw)) type = '客运';
        else type = '交通';
    }

    // 有效信息判定：至少要有「车次/航班」或「出发+到达站」或「时间」
    var useful = !!(codeInfo.code || (route.from && route.to) || departTime);
    if (!useful) return null;

    // 到达时间早于出发时间视为跨天（次日到达）
    var arriveDate = '';
    if (arriveTime && departTime && toMinutes(arriveTime) < toMinutes(departTime) && date) {
        arriveDate = addDays(date, 1);
    }

    // 完整度：用于前端展示「识别完整度」，提醒用户校对
    var score = 0;
    if (codeInfo.code) score += 25;
    if (route.from) score += 20;
    if (route.to) score += 20;
    if (date) score += 15;
    if (departTime) score += 15;
    if (arriveTime) score += 5;

    return {
        id: 'tk-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
        type: type,
        code: codeInfo.code,
        from: route.from,
        to: route.to,
        departDate: date,
        departTime: departTime,
        arriveTime: arriveTime,
        arriveDate: arriveDate,
        price: price,
        seat: seat,
        confidence: score,
        raw: raw.slice(0, 600),
    };
}

/**
 * 解析多张图片 OCR 文本，去重并返回票据数组。
 * @param {Array<string>} texts 每张票据的 OCR 文本
 * @param {object} options { baseYear, defaultDate }
 */
function parseTickets(texts, options) {
    var list = [];
    var seen = {};
    (texts || []).forEach(function (t) {
        var tk = parseTicketText(t, options);
        if (!tk) return;
        var key = [tk.code, tk.from, tk.to, tk.departDate, tk.departTime].join('|');
        if (seen[key]) return;
        seen[key] = true;
        list.push(tk);
    });
    return list;
}

/** 把结构化票据转成「交通」字段的人类可读文案 */
function ticketsToTransportText(tickets) {
    return (tickets || []).map(function (t) {
        var parts = [];
        if (t.code) parts.push(t.code);
        if (t.from || t.to) parts.push((t.from || '?') + '→' + (t.to || '?'));
        if (t.departDate) parts.push(t.departDate.slice(5) + (t.departTime ? ' ' + t.departTime : ''));
        else if (t.departTime) parts.push(t.departTime);
        if (t.arriveTime) parts.push('至 ' + t.arriveTime);
        return parts.join(' ') || '已识别交通票据';
    }).join(' · ');
}

/** 站名/机场名是否命中目的地城市（忽略「市/站/机场/东南西北」后缀） */
function cityHit(name, destination) {
    var n = String(name || '').replace(/(?:市|省|区|机场|站|东|西|南|北)$/g, '').trim();
    var d = String(destination || '').replace(/(?:市|省|区)$/g, '').trim();
    if (!n || !d) return false;
    return n.indexOf(d) >= 0 || d.indexOf(n) >= 0;
}

/**
 * 按出行日期计算每日交通窗口，供时间轴避让。
 * - 去程票（前往目的地）：生效「到达窗口」，到达后 30~45 分钟出站转场，之后才排游玩（noTourBefore）
 * - 返程票（离开目的地）：生效「出发窗口」，发车前 60~120 分钟进站/值机，之前结束游玩（noTourAfter）
 * - 方向无法判定（未填目的地或站点不含目的地）：两个窗口都保守生效
 *
 * @param {Array} tickets 结构化票据
 * @param {Array<string>} dateList 逐日日期 ['YYYY-MM-DD', ...]
 * @param {string} destination 目的地城市（用于判定去程/返程）
 * @returns {object} { 'YYYY-MM-DD': { depart: [], arrive: [], noTourBefore, noTourAfter, optimized } }
 */
function buildTicketWindows(tickets, dateList, destination) {
    var map = {};
    (dateList || []).forEach(function (d) { map[d] = { depart: [], arrive: [], noTourBefore: '', noTourAfter: '', optimized: false }; });
    var dest = String(destination || '').trim();
    (tickets || []).forEach(function (t) {
        if (!t || !t.departDate || !t.departTime) return;
        var title = (t.code ? t.code + ' ' : '') + (t.from || '出发地') + '→' + (t.to || '目的地');
        var isFlight = t.type === '航班';
        var preMin = isFlight ? 120 : 60;    // 航班提前 2 小时值机安检，铁路提前 1 小时进站
        var postMin = isFlight ? 45 : 30;    // 航班出站转场 45 分钟，铁路 30 分钟
        var toDest = cityHit(t.to, dest);
        var fromDest = cityHit(t.from, dest);
        var isOutbound = !!dest && toDest && !fromDest;   // 去程：去目的地
        var isReturn = !!dest && fromDest && !toDest;     // 返程：离开目的地
        var useDepart = !isOutbound;                      // 去程在出发地，不占用目的地当天上午
        var useArrive = !isReturn && !!t.arriveTime;      // 返程到达外省，不占用目的地当天下午

        // 发车前窗口：出发当天
        if (useDepart && map[t.departDate]) {
            map[t.departDate].depart.push({
                time: t.departTime,
                title: '交通 · ' + title,
                ticket: t,
                kind: 'depart',
                buffer: '提前 ' + preMin + ' 分钟' + (isFlight ? '值机安检' : '进站候车') + '，已避开游玩安排',
            });
            map[t.departDate].noTourAfter = map[t.departDate].noTourAfter
                ? minTime(map[t.departDate].noTourAfter, fromMinutes(toMinutes(t.departTime) - preMin))
                : fromMinutes(toMinutes(t.departTime) - preMin);
            map[t.departDate].optimized = true;
        }
        // 到达后窗口：到达日（默认同日，跨天取 arriveDate）
        var aDate = t.arriveDate || t.departDate;
        var aTime = t.arriveTime || t.departTime;
        if (useArrive && map[aDate]) {
            map[aDate].arrive.push({
                time: aTime,
                title: '抵达 · ' + title,
                ticket: t,
                kind: 'arrive',
                buffer: '预留 ' + postMin + ' 分钟出站转场，已顺延游玩安排',
            });
            map[aDate].noTourBefore = map[aDate].noTourBefore
                ? maxTime(map[aDate].noTourBefore, fromMinutes(toMinutes(aTime) + postMin))
                : fromMinutes(toMinutes(aTime) + postMin);
            map[aDate].optimized = true;
        }
    });
    return map;
}

function minTime(a, b) {
    var x = toMinutes(a), y = toMinutes(b);
    return (x >= 0 && (y < 0 || x <= y)) ? a : b;
}

function maxTime(a, b) {
    var x = toMinutes(a), y = toMinutes(b);
    return (x >= 0 && (y < 0 || x >= y)) ? a : b;
}

module.exports = {
    parseTicketText,
    parseTickets,
    ticketsToTransportText,
    buildTicketWindows,
    normalizeDate,
    toMinutes,
    fromMinutes,
    addDays,
};
