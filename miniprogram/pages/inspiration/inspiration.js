/**
 * 灵感归集页（纯本地版，支撑功能 P1）
 * ============================================================
 * 对应设计文档六「灵感收集与本地 OCR」+ 三（二）要素抽取：
 *   - 只接收用户逐条主动分享的文本/图片，不扫描相册、不上传。
 *   - 文本/图片要点进入本地状态；用 extract.js 规则抽取六要素（带来源与置信度）。
 *   - 图片识别：本版本为本地预制解析（不联网），结果可核查可修正后收录。
 *   - 抽取结果写入 local-state.extracted，供「方案」页生成候选使用。
 */
var store = require('../../utils/local-store');
var extract = require('../../utils/extract');

// 本地预制图片解析（离线可演示，界面标注来源）
var LOCAL_DEMOS = [
    { title: '楼外楼 · 杭帮菜', place: '孤山路 30 号', tags: ['餐饮', '正餐'], summary: '识别到餐厅图片：杭帮菜馆，适合安排一顿正餐' },
    { title: '西湖断桥步行', place: '西湖景区', tags: ['景点', '慢走'], summary: '识别到景区照片：断桥与白堤，适合半天慢走' },
    { title: '高铁 G7373 到站', place: '杭州东站', tags: ['交通', '票务'], summary: '识别到车票图片：上海虹桥 → 杭州东，3 人同行' },
];

Page({
    data: {
        items: [],
        extracted: [],
        draft: '',
        msg: '',
        imagePaths: [],
        recognizing: false,
        recogReady: false,
        recogTitle: '', recogPlace: '', recogTags: '', recogText: '',
    },

    onShow: function () { this.load(); },

    load: function () {
        var st = store.getState();
        var items = st.inspirations || [];
        var extracted = (st.extracted && st.extracted.length) ? st.extracted : extract.extractAll(items);
        this.setData({ items: items, extracted: extracted, msg: '' });
    },

    onDraft: function (e) { this.setData({ draft: e.detail.value, msg: '' }); },

    addText: function () {
        var text = (this.data.draft || '').trim();
        if (!text) { this.setData({ msg: '请先输入分享内容' }); return; }
        var st = store.getState();
        var items = (st.inspirations || []).slice();
        items.unshift({
            id: 'insp-' + Date.now(), type: 'chat', typeName: '文本分享',
            text: text, from: '我 · 主动分享', time: this.now(), source: '用户主动分享', custom: true,
        });
        var extracted = extract.extractAll(items);
        store.save({ inspirations: items, extracted: extracted });
        this.setData({ draft: '', msg: '已收录并重新抽取要素' });
        this.load();
    },

    removeCustom: function (e) {
        var id = e.currentTarget.dataset.id;
        var st = store.getState();
        var items = (st.inspirations || []).filter(function (i) { return i.id !== id; });
        var extracted = extract.extractAll(items);
        store.save({ inspirations: items, extracted: extracted });
        this.load();
    },

    chooseImage: function () {
        var self = this;
        wx.chooseMedia({
            count: 2, mediaType: ['image'], sourceType: ['album', 'camera'], sizeType: ['compressed'],
            success: function (res) {
                var paths = ((res && res.tempFiles) || []).map(function (f) { return f.tempFilePath; }).filter(Boolean);
                self.setData({ imagePaths: paths.slice(0, 2), recogReady: false });
            },
        });
    },

    removeImage: function (e) {
        var idx = Number(e.currentTarget.dataset.index);
        var list = this.data.imagePaths.slice();
        list.splice(idx, 1);
        this.setData({ imagePaths: list, recogReady: false });
    },

    recognizeImages: function () {
        if (!this.data.imagePaths.length) { this.setData({ msg: '请先选取图片' }); return; }
        this.setData({ recognizing: true });
        var self = this;
        setTimeout(function () {
            var d = LOCAL_DEMOS[Math.floor(Math.random() * LOCAL_DEMOS.length)];
            self.setData({
                recognizing: false, recogReady: true,
                recogTitle: d.title, recogPlace: d.place,
                recogTags: d.tags.join('、'), recogText: d.summary,
                msg: '本地预制解析完成（非云端识别），请核查修正后收录',
            });
        }, 500);
    },

    onRecogField: function (e) {
        var field = e.currentTarget.dataset.field;
        var patch = {};
        patch[field] = e.detail.value;
        this.setData(patch);
    },

    saveRecognition: function () {
        var text = '【' + this.data.recogTitle + '】' + this.data.recogText
            + (this.data.recogPlace ? ' 地点：' + this.data.recogPlace : '')
            + (this.data.recogTags ? ' 标签：' + this.data.recogTags : '');
        var st = store.getState();
        var items = (st.inspirations || []).slice();
        items.unshift({
            id: 'insp-img-' + Date.now(), type: 'image', typeName: '图片识别',
            text: text, from: '我 · 图片识别', time: this.now(), source: '本地预制解析', custom: true,
        });
        var extracted = extract.extractAll(items);
        store.save({ inspirations: items, extracted: extracted });
        this.setData({
            imagePaths: [], recogReady: false, recogTitle: '', recogPlace: '', recogTags: '', recogText: '',
        });
        this.setData({ msg: '已收录为灵感并更新抽取结果' });
        this.load();
    },

    clearRecognition: function () {
        this.setData({
            imagePaths: [], recogReady: false, recogTitle: '', recogPlace: '', recogTags: '', recogText: '',
        });
    },

    now: function () {
        var d = new Date();
        return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    },

    goPlan: function () { wx.switchTab({ url: '/pages/plan/plan' }); },
});
