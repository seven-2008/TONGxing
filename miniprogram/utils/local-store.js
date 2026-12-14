/**
 * 本地状态中心（纯本地架构的唯一数据入口）
 * ============================================================
 * 设计目标（对应《同行软件设计方案》三、总体设计 / 七、数据结构）：
 *   - 纯本地、零后端、不上传：所有数据只保存在本机的 wx.Storage。
 *   - 全量 JSON 单对象：行程、方案、成员、支出、订单、报价、天气、AI 记录、归档、设置。
 *   - 状态变更后统一调用 save()，触发防抖备份；关键节点写快照（最多 20 份）。
 *   - 老数据加载时自动补默认值（deepFill），避免升级后字段缺失。
 *
 * 依赖：无（仅微信基础库 wx.getStorageSync / wx.setStorageSync）。
 * 调用方：所有页面；不再使用 cloud.js / plan-store.js / friends-store.js。
 */

var STATE_KEY = 'tongxing-local-state-v1';
var SNAPSHOT_PREFIX = 'tongxing-snapshot-';
var SNAPSHOT_MAX = 20;

/** 默认状态骨架 —— 任何字段缺失都会用这里的同名字段补齐 */
function defaultState() {
    return {
        version: 1,
        profile: { name: '旅行者', emoji: '🧳' },   // 本地身份（仅演示多人切换，不联网）
        members: [],                                  // 成员与时间：{name, windows:{date:{am,pm,night}}}
        inspirations: [],                             // 灵感归集：{id,type,text,from,time,source}
        extracted: [],                                // 抽取字段：{key,value,conf,source,editable}
        cityProfile: null,                            // 当前城市画像（见 city-profiles.js）
        candidates: [],                               // 候选方案（见 plan-engine.js）
        votes: {},                                    // 方案投票：{planId: 票数}
        finalPlanId: '',                              // 用户一键确定的最终方案 id
        timeline: [],                                 // 行程时间轴：{day,time,title,place,affected,backup}
        scenarios: [],                                // 变化应对：{id,type,impact,backup,status,day,time}
        expenses: [],                                 // 费用分摊：{id,title,amount,payer,participants}
        orders: [],                                   // 订单管理：{id,title,amount,status,source}
        weatherCache: {},                             // 天气缓存：{city:{fetchedAt,data}}
        archives: [],                                 // 历史归档：{id,trip,finalPlan,timeline,createdAt}
        settings: { autoBackup: true, lastBackupAt: '', defaultCity: '杭州' },
        auth: { loggedIn: false, code: '', loginAt: '', guest: false },   // 本地登录态：wx.login code 仅作本机标识，不上传
        // 云端协同行程：仅存行程 id/码/角色（真正数据在 tx_trips），null 表示未加入
        cloudTrip: null,   // {id, code, title, isOwner, joinedAt}
    };
}

/** 深拷贝（状态对象只含 JSON 可序列化数据） */
function clone(v) {
    return JSON.parse(JSON.stringify(v));
}

/**
 * 老数据补默认值：defaults 里有、raw 里没有（或类型不符）的字段用默认值填上。
 * 只补一层结构与常见嵌套对象，足够覆盖版本升级场景。
 */
function deepFill(raw, defaults) {
    var out = raw && typeof raw === 'object' ? raw : {};
    Object.keys(defaults).forEach(function (key) {
        var d = defaults[key];
        var r = out[key];
        if (r === undefined || r === null) {
            out[key] = clone(d);
        } else if (Array.isArray(d)) {
            if (!Array.isArray(r)) out[key] = clone(d);
        } else if (typeof d === 'object') {
            if (typeof r !== 'object' || Array.isArray(r)) {
                out[key] = clone(d);
            } else {
                deepFill(r, d);
            }
        }
    });
    return out;
}

var cache = null;          // 内存态，避免每次读盘
var saveTimer = null;      // 防抖定时器

/** 读取全量状态（首次读盘并补默认值） */
function getState() {
    if (cache) return cache;
    var raw = null;
    try {
        raw = JSON.parse(wx.getStorageSync(STATE_KEY) || 'null');
    } catch (e) {
        raw = null;
    }
    cache = deepFill(raw, defaultState());
    return cache;
}

/** 立即落盘（不做防抖，供 save() 与 snapshot() 内部使用） */
function flush() {
    try {
        wx.setStorageSync(STATE_KEY, JSON.stringify(cache || getState()));
        return true;
    } catch (e) {
        return false;
    }
}

/**
 * 保存状态：合入 patch（可选）→ 防抖落盘。
 * @param {object} patch 要合并的顶层字段，如 { candidates: [...] }
 */
function save(patch) {
    var st = getState();
    if (patch && typeof patch === 'object') {
        Object.keys(patch).forEach(function (k) { st[k] = patch[k]; });
    }
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
        saveTimer = null;
        flush();
    }, 200);
    return st;
}

/** 写一个本地快照（最多保留 SNAPSHOT_MAX 份，超出删除最旧） */
function snapshot(tag) {
    flush(); // 先确保当前状态已落盘
    var key = SNAPSHOT_PREFIX + Date.now();
    var st = getState();
    st.settings = st.settings || {};
    st.settings.lastBackupAt = new Date().toISOString();
    try {
        wx.setStorageSync(key, JSON.stringify({
            tag: tag || '手动备份',
            at: st.settings.lastBackupAt,
            state: st,
        }));
        pruneSnapshots();
        return true;
    } catch (e) {
        return false;
    }
}

/** 列出快照（新→旧，含 key / tag / at） */
function listSnapshots() {
    var out = [];
    try {
        var info = wx.getStorageInfoSync();
        var keys = (info && info.keys) || [];
        keys.filter(function (k) { return k.indexOf(SNAPSHOT_PREFIX) === 0; })
            .sort().reverse().forEach(function (k) {
                try {
                    var s = JSON.parse(wx.getStorageSync(k) || '{}');
                    out.push({ key: k, tag: s.tag || '备份', at: s.at || '' });
                } catch (e) { /* 跳过损坏快照 */ }
            });
    } catch (e) { /* 环境不支持时返回空 */ }
    return out;
}

/** 保留最新 SNAPSHOT_MAX 份，删除其余 */
function pruneSnapshots() {
    var list = listSnapshots();
    for (var i = SNAPSHOT_MAX; i < list.length; i += 1) {
        try { wx.removeStorageSync(list[i].key); } catch (e) { /* 忽略 */ }
    }
}

/** 从某个快照恢复（返回是否成功） */
function restore(key) {
    try {
        var s = JSON.parse(wx.getStorageSync(key) || 'null');
        if (!s || !s.state) return false;
        cache = deepFill(s.state, defaultState());
        return flush();
    } catch (e) {
        return false;
    }
}

/** 清空当前状态（恢复出厂，快照不受影响） */
function reset() {
    cache = defaultState();
    return flush();
}

/** JSON 导出（供页面复制到剪贴板 / 转发文件） */
function exportJson() {
    flush();
    return JSON.stringify(getState());
}

/** JSON 导入（校验字段后 deepFill 合入） */
function importJson(text) {
    try {
        var obj = JSON.parse(text);
        if (!obj || typeof obj !== 'object') return false;
        cache = deepFill(obj, defaultState());
        return flush();
    } catch (e) {
        return false;
    }
}

module.exports = {
    getState,
    save,
    flush,
    snapshot,
    listSnapshots,
    restore,
    reset,
    exportJson,
    importJson,
    defaultState,
};
