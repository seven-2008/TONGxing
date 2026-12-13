/**
 * 更多页（辅助功能入口 + 数据与备份）
 * 对应设计文档六：成员与时间、费用分摊、订单、数据与备份、本地身份。
 * 纯本地：数据导入导出、快照备份恢复、重置。
 */
var store = require('../../utils/local-store');

Page({
    data: {
        profile: null,
        snapshotCount: 0,
        msg: '',
    },

    onShow: function () { this.load(); },

    load: function () {
        this.setData({
            profile: store.getState().profile,
            snapshotCount: store.listSnapshots().length,
        });
    },

    go: function (e) { wx.navigateTo({ url: e.currentTarget.dataset.url }); },

    editName: function () {
        var self = this;
        wx.showModal({
            title: '本地身份', editable: true,
            content: this.data.profile.name,
            success: function (res) {
                if (!res.confirm) return;
                getApp().setProfile(res.content, self.data.profile.emoji);
                self.setData({ profile: store.getState().profile });
            },
        });
    },

    /** 导出全量 JSON 到剪贴板（供用户自行保存/转发） */
    exportData: function () {
        var text = store.exportJson();
        var self = this;
        wx.setClipboardData({
            data: text,
            success: function () { self.setData({ msg: '全量数据 JSON 已复制，可粘贴保存到备忘录/文件' }); },
        });
    },

    /** 从剪贴板导入 JSON */
    importData: function () {
        var self = this;
        wx.getClipboardData({
            success: function (res) {
                var ok = store.importJson(res.data || '');
                self.setData({ msg: ok ? '导入成功，数据已恢复' : '导入失败：剪贴板内容不是有效数据' });
                if (ok) self.load();
            },
        });
    },

    /** 手动快照备份 */
    backup: function () {
        var ok = store.snapshot('手动备份');
        this.setData({ msg: ok ? '已生成本地快照' : '备份失败：存储空间不足' });
        this.load();
    },

    /** 查看快照列表并恢复 */
    restoreMenu: function () {
        var self = this;
        var list = store.listSnapshots();
        if (!list.length) { this.setData({ msg: '暂无快照' }); return; }
        var items = list.slice(0, 10).map(function (s) { return s.tag + ' · ' + s.at.slice(0, 16); });
        wx.showActionSheet({
            itemList: items,
            success: function (res) {
                var target = list[res.tapIndex];
                wx.showModal({
                    title: '恢复快照', content: '恢复到「' + target.tag + '」？当前数据将被覆盖（可先导出备份）。',
                    success: function (r) {
                        if (!r.confirm) return;
                        var ok = store.restore(target.key);
                        self.setData({ msg: ok ? '已恢复快照' : '恢复失败' });
                        self.load();
                    },
                });
            },
        });
    },

    /** 退出登录：清登录态，回到启动登录页（业务数据保留） */
    logout: function () {
        var self = this;
        wx.showModal({
            title: '退出登录', content: '退出后需重新登录；本机数据不会删除。确定退出？',
            success: function (res) {
                if (!res.confirm) return;
                getApp().logout();
                wx.reLaunch({ url: '/pages/login/login' });
            },
        });
    },

    /** 重置（恢复出厂，快照保留） */
    reset: function () {
        var self = this;
        wx.showModal({
            title: '重置数据', content: '清空当前全部数据？快照会保留，可在快照恢复。',
            success: function (res) {
                if (!res.confirm) return;
                store.reset();
                self.setData({ msg: '已重置' });
                self.load();
            },
        });
    },
});
