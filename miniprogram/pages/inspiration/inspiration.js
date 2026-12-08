/**
 * 灵感归集页（前端职责）
 *
 * 在本页原有「文本分享」基础上，新增「智能识别图片」能力：
 *   选取图片 → 调用 utils/image-recognition.js → 得到结构化要点 → 用户修正 → 收录为灵感。
 *
 * 数据口径：demo 灵感来自 utils/demo-data.js，本机新增灵感存 wx.Storage，
 * 与网页版 localStorage 行为一致；页面不直接读写云端表。
 */
const { DATA_HZ, DATA_CD } = require('../../utils/demo-data');
const recognition = require('../../utils/image-recognition');

const DEMO = { hz: DATA_HZ, cd: DATA_CD };
const STORE_KEY = 'tongxing-miniprogram-insp-v1';

// 本机补充的灵感（与网页版 localStorage 行为一致）
function readCustom() {
    try {
        const raw = wx.getStorageSync(STORE_KEY);
        return raw && typeof raw === 'object' ? raw : { hz: [], cd: [] };
    } catch (e) {
        return { hz: [], cd: [] };
    }
}

function saveCustom(v) {
    try {
        wx.setStorageSync(STORE_KEY, v);
    } catch (e) { /* 忽略存储异常 */ }
}

Page({
    data: {
        tripId: 'hz',
        trip: null,
        items: [],            // demo + 本机新增
        customCount: 0,
        draft: '',
        parsing: false,
        msg: '',

        // ---------- 智能识别图片 ----------
        imagePaths: [],       // 已选图片的临时路径，仅用于本页预览
        recognizing: false,   // 识别进行中，防止重复点击
        recogMsg: '',         // 识别区提示文案
        recogReady: false,    // 是否已有可修正/可收录的识别结果
        recogSource: '',      // 'ai' 云端识别 / 'demo' 本地预制解析
        recogTitle: '',
        recogPlace: '',
        recogTags: '',
        recogText: '',
    },

    onLoad() {
        this.apply(this.data.tripId);
    },

    apply(tripId) {
        const t = DEMO[tripId] || DATA_HZ;
        const custom = readCustom()[tripId] || [];
        const items = t.inspirations.concat(custom);
        this.setData({
            tripId,
            trip: t,
            items,
            customCount: custom.length,
            msg: '',
        });
    },

    switchTrip(e) {
        this.apply(e.currentTarget.dataset.id);
    },

    onDraft(e) {
        this.setData({ draft: e.detail.value, msg: '' });
    },

    // 预制演示解析：把草稿作为一条「聊天分享」灵感收录（与网页版演示口径一致）
    parseDraft() {
        const text = (this.data.draft || '').trim();
        if (!text) {
            this.setData({ msg: '请先输入要分享的内容' });
            return;
        }
        if (this.data.parsing) return;
        this.setData({ parsing: true });
        setTimeout(() => {
            const custom = readCustom();
            const id = `${this.data.tripId}-c${Date.now()}`;
            custom[this.data.tripId] = custom[this.data.tripId] || [];
            custom[this.data.tripId].push({
                id,
                type: 'chat',
                typeName: '聊天分享',
                text: `「${text}」`,
                from: '我 · 手动分享',
                time: this.now(),
                status: '已解析',
                source: '用户主动分享',
                custom: true,          // 标记为本机新增，清单里显示「删除」
            });
            saveCustom(custom);
            this.apply(this.data.tripId);
            this.setData({ parsing: false, draft: '', msg: '已收录并解析（预制演示）' });
        }, 600);
    },

    removeCustom(e) {
        const { id } = e.currentTarget.dataset;
        const custom = readCustom();
        custom[this.data.tripId] = (custom[this.data.tripId] || []).filter((x) => x.id !== id);
        saveCustom(custom);
        this.apply(this.data.tripId);
    },

    // ---------- 智能识别图片：选图 ----------

    /** 必须由用户点击触发；不主动扫描相册 */
    async chooseImage() {
        if (this.data.recognizing) return;
        const paths = await recognition.chooseImages(3);
        if (!paths.length) {
            this.setData({ recogMsg: '已取消选图' });
            return;
        }
        const merged = this.data.imagePaths.concat(paths).slice(0, 3);
        this.setData({
            imagePaths: merged,
            recogMsg: `已选择 ${merged.length} 张图片，点「AI 识别并提取要点」开始`,
        });
    },

    removeImage(e) {
        const idx = Number(e.currentTarget.dataset.index);
        const list = this.data.imagePaths.slice();
        if (idx >= 0 && idx < list.length) list.splice(idx, 1);
        this.setData({ imagePaths: list, recogMsg: list.length ? '已移除该图片' : '已清空图片' });
    },

    // ---------- 智能识别图片：识别与修正 ----------

    async recognizeImages() {
        if (this.data.recognizing) return;
        if (!this.data.imagePaths.length) {
            this.setData({ recogMsg: '请先点「选取图片」选择要识别的图片' });
            return;
        }
        this.setData({ recognizing: true, recogReady: false, recogMsg: '正在识别图片，请稍候…' });
        try {
            const res = await recognition.recognize(this.data.imagePaths);
            if (!res.ok || !res.fields) {
                this.setData({ recognizing: false, recogMsg: res.error || '识别失败，请重试' });
                return;
            }
            const f = res.fields;
            this.setData({
                recognizing: false,
                recogReady: true,
                recogSource: res.source,
                recogTitle: f.title,
                recogPlace: f.place,
                recogTags: (f.tags || []).join('、'),
                recogText: f.summary,
                recogMsg: res.source === 'ai'
                    ? `AI 识别完成（${res.model}），请核查并修正后收录`
                    : `已使用本地预制解析：${res.error}`,
            });
        } catch (e) {
            this.setData({
                recognizing: false,
                recogMsg: '识别失败：' + ((e && e.message) || '请稍后重试'),
            });
        }
    },

    /** 识别结果各输入框共用：通过 data-field 指定要写回的 data 字段 */
    onRecogField(e) {
        const field = e.currentTarget.dataset.field;
        if (!field) return;
        this.setData({ [field]: e.detail.value });
    },

    /** 把修正后的字段拼成一条灵感正文（与 demo 条目的 text 字段同构） */
    composeRecogText() {
        const parts = [];
        const title = (this.data.recogTitle || '').trim();
        const summary = (this.data.recogText || '').trim();
        const place = (this.data.recogPlace || '').trim();
        const tags = (this.data.recogTags || '').trim();
        if (title) parts.push(`【${title}】`);
        if (summary) parts.push(summary);
        if (place) parts.push(`地点：${place}`);
        if (tags) parts.push(`标签：${tags}`);
        return parts.join(' ');
    },

    saveRecognition() {
        if (!this.data.recogReady) return;
        const text = this.composeRecogText();
        if (!text) {
            this.setData({ recogMsg: '识别结果为空，请先补充内容' });
            return;
        }
        const custom = readCustom();
        const id = `${this.data.tripId}-img${Date.now()}`;
        custom[this.data.tripId] = custom[this.data.tripId] || [];
        custom[this.data.tripId].push({
            id,
            type: 'image',
            typeName: '截图分享',
            text,
            from: '我 · 图片识别',
            time: this.now(),
            status: this.data.recogSource === 'ai' ? 'AI 已识别' : '本地预制解析',
            source: this.data.recogSource === 'ai' ? 'AI 图片识别' : '本地预制识别',
            custom: true,
        });
        saveCustom(custom);
        this.apply(this.data.tripId);          // apply 会清空 msg，故提示在其后设置
        this.clearRecognition();
        this.setData({ msg: '图片要点已收录为灵感' });
    },

    /** 取消/重置识别区：同时清空图片与表单，避免误收录 */
    clearRecognition() {
        this.setData({
            imagePaths: [],
            recognizing: false,
            recogReady: false,
            recogSource: '',
            recogTitle: '',
            recogPlace: '',
            recogTags: '',
            recogText: '',
            recogMsg: '',
        });
    },

    now() {
        const d = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    },

    goAi() {
        wx.navigateTo({ url: '/pages/ai/ai' });
    },
});
