/**
 * 首页总览（辅助功能，对应设计文档六）
 * 聚合统计卡、六步闭环、快捷入口、已确定的方案；纯本地状态，不联网。
 */
var store = require('../../utils/local-store');

Page({
    data: {
        profile: null,
        stats: { candidates: 0, inspirations: 0, scenarios: 0, archives: 0, expenses: 0 },
        loopSteps: [
            { name: '主动分享', desc: '灵感归集 · 图片/文本' },
            { name: '要素抽取', desc: '带来源与置信度' },
            { name: '城市分析', desc: '天气/报价/时间/路况' },
            { name: '行程生成', desc: '硬约束 + 加权评分' },
            { name: '变化应对', desc: '红字警告 + 备选' },
            { name: '确认归档', desc: '一键确定 + 回看' },
        ],
        finalPlan: null,
        privacy: '纯本地 · 零后端 · 不上传数据',
    },

    onShow: function () { this.load(); },

    load: function () {
        var st = store.getState();
        var fp = null;
        (st.candidates || []).forEach(function (c) {
            if (c.id === st.finalPlanId) fp = c;
        });
        this.setData({
            profile: st.profile,
            stats: {
                candidates: (st.candidates || []).length,
                inspirations: (st.inspirations || []).length,
                scenarios: (st.scenarios || []).length,
                archives: (st.archives || []).length,
                expenses: (st.expenses || []).length,
            },
            finalPlan: fp,
        });
    },

    go: function (e) { wx.navigateTo({ url: e.currentTarget.dataset.url }); },
    goTab: function (e) { wx.switchTab({ url: e.currentTarget.dataset.url }); },
});
