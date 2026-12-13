/**
 * 历史归档页（辅助功能，对应设计文档六「历史计划」）
 * 一键确定后自动归档；展示六步闭环与方案摘要，支持导出与删除。
 * 纯本地：归档存 local-state.archives。
 */
var store = require('../../utils/local-store');

Page({
    data: {
        archives: [],
        expanded: '',
        msg: '',
    },

    onShow: function () { this.load(); },

    load: function () {
        var st = store.getState();
        var archives = (st.archives || []).map(function (a) {
            var affected = ((a.timeline || []).filter(function (t) { return t.affected; })).length;
            return Object.assign({}, a, { affectedCount: affected });
        });
        this.setData({ archives: archives, msg: '' });
    },

    toggle: function (e) {
        var id = e.currentTarget.dataset.id;
        this.setData({ expanded: this.data.expanded === id ? '' : id });
    },

    /** 导出单个归档到剪贴板 */
    exportOne: function (e) {
        var id = e.currentTarget.dataset.id;
        var self = this;
        var found = (this.data.archives || []).find(function (a) { return a.id === id; });
        if (!found) return;
        wx.setClipboardData({
            data: JSON.stringify(found, null, 2),
            success: function () { self.setData({ msg: '归档 JSON 已复制' }); },
        });
    },

    remove: function (e) {
        var id = e.currentTarget.dataset.id;
        var self = this;
        wx.showModal({
            title: '删除归档', content: '确定删除这条归档吗？',
            success: function (res) {
                if (!res.confirm) return;
                var st = store.getState();
                var archives = (st.archives || []).filter(function (a) { return a.id !== id; });
                store.save({ archives: archives });
                self.setData({ msg: '已删除' });
                self.load();
            },
        });
    },
});
