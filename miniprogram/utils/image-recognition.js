/**
 * 灵感归集 · 图片智能识别模块（后端职责）
 *
 * 职责边界：只负责「选图 → 编码 → 调用云端视觉模型 → 解析结构化结果」，
 * 不直接操作页面 data、不写本地灵感存储；页面层拿到 fields 后自行决定如何展示与保存。
 *
 * 依赖：
 *   - ./cloud.js            唯一的云客户端实例（提供 cloud.llm.chat.completions）
 *   - 微信基础库 wx.chooseMedia / wx.compressImage / wx.getFileSystemManager
 *   - 云端模型目录中的视觉模型（glm-4.6v 等，supportsImages = true）
 *
 * 设计要点：
 *   1. 隐私：只有用户在页面上主动点选的图片才会被读取，不扫描相册、不后台上传。
 *   2. 兼容性：SDK 的 chat.completions.create() 只支持流式（stream: true），
 *      返回 AsyncIterable。这里用显式的 iterator.next() 累加，避免依赖 for await 语法，
 *      以兼容小程序基础库的 ES 语法转译范围。
 *   3. 降级：云端不可用 / 模型返回非结构化内容 / 未开通 LLM 时，
 *      自动回落到本地预制解析（与网页版演示口径一致），保证 prototype 始终可演示。
 */

const { cloud } = require('./cloud');

// 视觉模型候选顺序：优先原生视觉模型，其次免费轻量模型，最后交给 auto 路由。
// 固化在此处可避免每次识别都多一次 models.list() 网络往返；失败会依次尝试下一个。
const VISION_MODELS = ['glm-4.6v', 'hy4flash-free', 'auto'];

// 流式读取的安全上限，防止异常响应导致长时间占用主线程
const MAX_CHUNKS = 2000;
const MAX_TEXT = 12000;

// 系统提示词：强制模型只输出约定的 JSON，便于客户端稳定解析
const SYSTEM_PROMPT = [
    '你是旅行灵感整理助手。用户会主动分享 1~3 张图片，可能是景点照片、聊天截图、车票、菜单或收藏页。',
    '请识别图片中的关键信息，提取可用于旅行行程规划的要点。',
    '只输出一个 JSON 对象，不要输出解释文字，不要使用 Markdown 代码块。',
    'JSON 字段固定为：{"title":"不超过18字的简短标题","place":"地点，没有则空字符串","tags":["不超过3个标签"],"summary":"不超过60字的一句话描述"}',
    '若图片与旅行无关，title 填「未识别到旅行信息」，并在 summary 中说明原因。',
].join('\n');

const USER_PROMPT = '请识别这些图片，提取可用于旅行行程规划的要点，按约定的 JSON 格式输出。';

// 本地预制解析结果：与网页版 js/app.js 的 RECOG_DEMO 口径一致
const LOCAL_DEMOS = [
    {
        title: '楼外楼 · 杭帮菜',
        place: '孤山路 30 号',
        tags: ['餐饮', '正餐'],
        summary: '识别到餐厅图片：杭帮菜馆，适合安排一顿正餐',
    },
    {
        title: '西湖断桥步行',
        place: '西湖景区',
        tags: ['景点', '慢走'],
        summary: '识别到景区照片：断桥与白堤，适合半天慢走',
    },
    {
        title: '高铁 G7373 到站',
        place: '杭州东站',
        tags: ['交通', '票务'],
        summary: '识别到车票图片：上海虹桥 → 杭州东，3 人同行',
    },
];

/** 只取限长字符串，避免模型输出过长撑爆页面 */
function safeStr(v, max) {
    return String(v === undefined || v === null ? '' : v).trim().slice(0, max);
}

/**
 * 主动选图：必须由用户点击触发；返回临时文件路径数组。
 * @param {number} count 最多选择的图片数
 * @returns {Promise<string[]>} 用户取消或失败时返回空数组
 */
function chooseImages(count) {
    return new Promise((resolve) => {
        // 极低版本基础库没有 chooseMedia 时直接放弃，由页面提示手动输入
        if (!wx.chooseMedia) {
            resolve([]);
            return;
        }
        wx.chooseMedia({
            count: count || 3,
            mediaType: ['image'],
            sourceType: ['album', 'camera'],
            sizeType: ['compressed'],
            success: (res) => {
                const files = (res && res.tempFiles) || [];
                resolve(files.map((f) => f && f.tempFilePath).filter(Boolean));
            },
            fail: () => resolve([]),
        });
    });
}

/** 压缩图片，失败时回退原图（不影响主流程） */
function compress(src) {
    return new Promise((resolve) => {
        if (!wx.compressImage) {
            resolve(src);
            return;
        }
        wx.compressImage({
            src,
            quality: 60,
            success: (res) => resolve((res && res.tempFilePath) || src),
            fail: () => resolve(src),
        });
    });
}

/**
 * 判定图片 MIME：优先看 base64 文件头（小程序临时路径常常没有扩展名），
 * 头部特征不明显时再回退到路径后缀。data URI 必须带正确类型，否则模型侧可能解码失败。
 */
function guessMime(path, base64) {
    const head = String(base64 || '').slice(0, 16);
    if (head.indexOf('/9j/') === 0) return 'image/jpeg';   // JPEG: FF D8 FF
    if (head.indexOf('iVBOR') === 0) return 'image/png';   // PNG: 89 50 4E 47
    if (head.indexOf('R0lG') === 0) return 'image/gif';    // GIF: GIF8
    if (head.indexOf('UklG') === 0) return 'image/webp';   // RIFF 容器（webp）

    const p = String(path || '').toLowerCase();
    if (p.indexOf('.png') >= 0) return 'image/png';
    if (p.indexOf('.webp') >= 0) return 'image/webp';
    if (p.indexOf('.gif') >= 0) return 'image/gif';
    return 'image/jpeg';
}

/**
 * 把本地临时图片转成 base64 data URI（视觉模型接受的 image_url 形式）。
 * 先压缩再编码，控制请求体体积。
 */
async function toDataUrl(path) {
    const compressed = await compress(path);
    const fs = wx.getFileSystemManager();
    const base64 = fs.readFileSync(compressed, 'base64');
    return `data:${guessMime(compressed, base64)};base64,${base64}`;
}

/** 组装一次视觉识别请求：system + user(text + 若干 image_url) */
function buildParams(model, dataUrls) {
    const parts = [{ type: 'text', text: USER_PROMPT }];
    dataUrls.forEach((url) => {
        parts.push({ type: 'image_url', image_url: { url, detail: 'low' } });
    });
    return {
        model,
        stream: true, // SDK 强制要求 true，非流式会在发请求前被拒绝
        messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: parts },
        ],
        max_tokens: 600,
    };
}

/**
 * 累加流式分片里的 delta.content，返回模型完整文本。
 * 兼容两种返回形态：async generator（自带 next）与仅实现 Symbol.asyncIterator 的 iterable。
 */
async function collectStream(params) {
    const stream = cloud.llm.chat.completions.create(params);
    let iterator = null;

    if (stream && typeof stream.next === 'function') {
        iterator = stream;
    } else if (
        stream &&
        typeof Symbol !== 'undefined' &&
        Symbol.asyncIterator &&
        typeof stream[Symbol.asyncIterator] === 'function'
    ) {
        iterator = stream[Symbol.asyncIterator]();
    }

    if (!iterator || typeof iterator.next !== 'function') {
        throw new Error('SDK 未返回可迭代的流式响应');
    }

    let text = '';
    for (let i = 0; i < MAX_CHUNKS; i += 1) {
        const step = await iterator.next();
        if (!step || step.done) break;
        const chunk = step.value;
        const choices = chunk && chunk.choices;
        const delta = choices && choices[0] && choices[0].delta;
        // reasoning_content 是思考通道，不计入最终结果
        if (delta && typeof delta.content === 'string') {
            text += delta.content;
        }
        if (text.length > MAX_TEXT) break;
    }
    return text;
}

/** 从模型文本里稳健地提取 JSON（容忍 Markdown 代码块与前后解释文字） */
function parseResult(text) {
    if (!text) return null;
    const cleaned = String(text)
        .replace(/^```(?:json)?/i, '')
        .replace(/```$/, '')
        .trim();
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    const candidate = start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned;

    let obj = null;
    try {
        obj = JSON.parse(candidate);
    } catch (e) {
        return null;
    }
    if (!obj || typeof obj !== 'object') return null;

    const tags = Array.isArray(obj.tags)
        ? obj.tags.slice(0, 3).map((t) => safeStr(t, 12)).filter(Boolean)
        : [];
    return {
        title: safeStr(obj.title, 24) || '图片灵感',
        place: safeStr(obj.place, 40),
        tags,
        summary: safeStr(obj.summary, 120) || '识别到一张旅行相关图片',
    };
}

/** 构造降级结果：始终返回 ok，页面只通过 source 区分来源 */
function demoResult(reason) {
    const idx = Math.floor(Math.random() * LOCAL_DEMOS.length);
    return {
        ok: true,
        source: 'demo',
        model: '',
        fields: LOCAL_DEMOS[idx],
        raw: '',
        error: reason || '云端识别不可用，已使用本地预制解析',
    };
}

/**
 * 主入口：识别一组图片。
 * @param {string[]} paths wx.chooseMedia 返回的临时路径
 * @returns {Promise<{ok:boolean, source:string, model:string, fields:object, raw:string, error:string}>}
 */
async function recognize(paths) {
    const list = Array.isArray(paths) ? paths.slice(0, 3) : [];
    if (list.length === 0) {
        return { ok: false, source: '', model: '', fields: null, raw: '', error: '请先选择图片' };
    }

    // 1) 本地编码：任何一张读取失败都不影响其他图片
    const dataUrls = [];
    for (let i = 0; i < list.length; i += 1) {
        try {
            dataUrls.push(await toDataUrl(list[i]));
        } catch (e) { /* 单张失败跳过 */ }
    }
    if (dataUrls.length === 0) {
        return demoResult('图片读取失败，已使用本地预制解析');
    }

    // 2) 云端能力探测：未开通 llm 模块时直接降级，不抛异常打断页面
    const completions = cloud && cloud.llm && cloud.llm.chat && cloud.llm.chat.completions;
    if (!completions || typeof completions.create !== 'function') {
        return demoResult('当前环境未开通云端视觉识别，已使用本地预制解析');
    }

    // 3) 依次尝试候选模型，任一成功即返回
    let lastError = '';
    for (let i = 0; i < VISION_MODELS.length; i += 1) {
        const model = VISION_MODELS[i];
        try {
            const raw = await collectStream(buildParams(model, dataUrls));
            const fields = parseResult(raw);
            if (fields) {
                return { ok: true, source: 'ai', model, fields, raw, error: '' };
            }
            lastError = '模型返回内容无法解析为结构化结果';
        } catch (e) {
            lastError = (e && e.message) || '识别请求失败';
        }
    }
    return demoResult(lastError);
}

module.exports = {
    chooseImages,
    recognize,
};
