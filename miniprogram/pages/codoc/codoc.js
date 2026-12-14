/**
 * 好友协同编辑页
 * ============================================================
 * 两种形态（同一页面文件，按有无 id 区分）：
 *   1) 列表态（无 id）：我参与的协同文档 + 勾选好友新建
 *   2) 编辑态（有 id）：条目增删改 + 成员管理 + 每 3 秒轮询同步
 *
 * 协同逻辑（与云函数 LWW 算法对应）：
 *   - 每次编辑生成 operation {opId, kind, item}，提交 codocApi.sync。
 *   - 云函数返回最新全量视图，前端整体重绘 → 看到对方改动。
 *   - 提交失败的操作进入本地 _pending 队列，下次轮询成功后自动重发；
 *     因 opId 去重 + LWW，重复重发完全幂等，不会产生脏数据。
 *   - 编辑草稿 editing 与视图 items 分离，轮询刷新不会覆盖正在输入的内容。
 */
var codocApi = require('../../utils/codoc-api');
var cloudApi = require('../../utils/cloud-api');

var POLL_MS = 3000;

/** 空白条目 */
function blankItem() {
    return { id: '', day: '', time: '', title: '', place: '', note: '' };
}

Page({
    data: {
        docId: '',
        mode: 'list',          // list | edit
        cloudOk: true,
        errMsg: '',
        loading: true,

        // 列表态
        docs: [],
        friends: [],          // 可邀请好友（含 openid）
        newTitle: '',
        // 好友勾选状态直接挂在 friends 项的 _selected 上（WXML 不支持动态键 selected[openid]）

        // 编辑态
        doc: null,
        items: [],
        members: [],
        isOwner: false,
        editing: null,        // 正在编辑的条目草稿
        editingIsNew: false,
        syncMsg: '',
        busy: false,

        inviteFriends: [],    // 编辑态可邀请好友
        inviteNames: [],      // picker 显示用
    },

    _pollTimer: null,         // 轮询定时器
    _pending: [],             // 待重发 operations（离线队列）

    onLoad: function (query) {
        var id = query && query.id;
        if (id) {
            this.setData({ docId: id, mode: 'edit' });
        } else {
            this.setData({ mode: 'list' });
        }
    },

    onShow: function () {
        if (!codocApi.available()) {
            this.setData({ cloudOk: false, loading: false, errMsg: '当前微信版本不支持云开发' });
            return;
        }
        if (this.data.mode === 'edit') {
            this.openDoc();
        } else {
            this.loadList();
        }
    },

    onHide: function () { this.stopPoll(); },
    onUnload: function () { this.stopPoll(); },

    /* ==================== 列表态 ==================== */

    /** 拉取协同文档列表 + 好友列表（好友用于新建时勾选） */
    loadList: function () {
        var that = this;
        this.setData({ loading: true, errMsg: '' });
        Promise.all([
            codocApi.list(),
            cloudApi.list().catch(function () { return { ok: true, data: { list: [] } }; }),
        ]).then(function (res) {
            var docs = (res[0].data && res[0].data.list) || [];
            var friends = ((res[1].data && res[1].data.list) || []).map(function (f) {
                return Object.assign({}, f, { _selected: false });
            });
            that.setData({ loading: false, cloudOk: true, docs: docs, friends: friends });
        }).catch(function (e) {
            that.setData({ loading: false, cloudOk: false, errMsg: e.message || '加载失败' });
        });
    },

    /** 新建标题输入 */
    onNewTitleInput: function (e) {
        this.setData({ newTitle: e.detail.value });
    },

    /** 勾选好友（新建时作为初始成员） */
    toggleSelect: function (e) {
        var openid = e.currentTarget.dataset.openid;
        var friends = this.data.friends.map(function (f) {
            if (f.openid === openid) return Object.assign({}, f, { _selected: !f._selected });
            return f;
        });
        this.setData({ friends: friends });
    },

    /** 新建协同文档并进入编辑页 */
    createDoc: function () {
        var that = this;
        if (this.data.busy) return;
        var title = String(this.data.newTitle || '').trim() || '共享行程';
        var members = this.data.friends.filter(function (f) { return f._selected && f.openid; })
            .map(function (f) { return f.openid; });
        this.setData({ busy: true });
        codocApi.create(title, members).then(function (res) {
            var v = res.data || {};
            that.setData({ busy: false });
            wx.navigateTo({ url: '/pages/codoc/codoc?id=' + encodeURIComponent(v.id) });
        }).catch(function (e) {
            that.setData({ busy: false });
            wx.showToast({ title: e.message, icon: 'none' });
        });
    },

    /** 打开某份文档 */
    openDocById: function (e) {
        var id = e.currentTarget.dataset.id;
        if (!id) return;
        wx.navigateTo({ url: '/pages/codoc/codoc?id=' + encodeURIComponent(id) });
    },

    /* ==================== 编辑态 ==================== */

    /** 拉取文档并启动轮询 */
    openDoc: function () {
        var that = this;
        this.stopPoll();
        this.setData({ loading: true, errMsg: '' });
        codocApi.get(this.data.docId).then(function (res) {
            that.applyView(res.data || {});
            that.setData({ loading: false, cloudOk: true });
            that.loadFriendNames();
            that.flushPending();
            that.startPoll();
        }).catch(function (e) {
            that.setData({ loading: false, cloudOk: false, errMsg: e.message || '加载失败' });
        });
    },

    /** 把云端视图写入页面数据 */
    applyView: function (v) {
        this.setData({
            doc: v,
            items: (v.items || []).slice(),
            members: v.members || [],
            isOwner: !!v.isOwner,
        });
    },

    /** 编辑态拉取好友（邀请 picker 用） */
    loadFriendNames: function () {
        var that = this;
        cloudApi.list().then(function (res) {
            var fs = (res.data && res.data.list) || [];
            that.setData({
                inviteFriends: fs,
                inviteNames: fs.map(function (f) {
                    return (f.emoji || '🧳') + ' ' + (f.name || '旅行者') + '（' + (f.code || '') + '）';
                }),
            });
        }).catch(function () { /* 邀请不可用时保持空列表 */ });
    },

    /** 启动/停止轮询 */
    startPoll: function () {
        var that = this;
        this.stopPoll();
        this._pollTimer = setInterval(function () { that.pollOnce(); }, POLL_MS);
    },
    stopPoll: function () {
        if (this._pollTimer) {
            clearInterval(this._pollTimer);
            this._pollTimer = null;
        }
    },

    /** 轮询一次：拉取最新视图（静默失败，下轮再试） */
    pollOnce: function () {
        var that = this;
        if (this.data.busy) return;   // 有提交在飞，跳过本轮避免抖动
        codocApi.get(this.data.docId).then(function (res) {
            that.applyView(res.data || {});
            that.setData({ errMsg: '' });
            that.flushPending();
        }).catch(function () { /* 静默 */ });
    },

    /** 重发本地待同步操作（离线恢复后自动执行） */
    flushPending: function () {
        var that = this;
        if (!this._pending.length || this.data.busy) return;
        var ops = this._pending.slice();
        this.setData({ busy: true, syncMsg: '正在同步本地改动…' });
        codocApi.sync(this.data.docId, ops).then(function (res) {
            that._pending = [];
            that.applyView(res.data || {});
            that.setData({ busy: false, syncMsg: '已同步' });
        }).catch(function (e) {
            that.setData({ busy: false, syncMsg: '同步失败，将自动重试：' + e.message });
        });
    },

    /** 新增条目：打开空白草稿 */
    beginAdd: function () {
        this.setData({ editing: blankItem(), editingIsNew: true });
    },

    /** 编辑条目：拷贝一份草稿，不直接改视图 */
    beginEdit: function (e) {
        var id = e.currentTarget.dataset.id;
        var it = (this.data.items || []).find(function (x) { return x.id === id; });
        if (!it) return;
        this.setData({ editing: Object.assign({}, it), editingIsNew: false });
    },

    cancelEdit: function () {
        this.setData({ editing: null, editingIsNew: false });
    },

    /** 草稿字段输入 */
    onEditInput: function (e) {
        var field = e.currentTarget.dataset.field;
        var ed = Object.assign({}, this.data.editing);
        ed[field] = e.detail.value;
        this.setData({ editing: ed });
    },

    /** 保存草稿 → 生成 upsert 操作 */
    saveEdit: function () {
        var ed = this.data.editing;
        if (!ed) return;
        var title = String(ed.title || '').trim();
        if (!title) {
            this.setData({ syncMsg: '请填写「安排」字段' });
            return;
        }
        var item = Object.assign({}, ed, { title: title });
        if (!item.id) {
            item.id = 'it-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
        }
        this.commitOps([{ opId: codocApi.opId(), kind: 'upsert', item: item }]);
        this.setData({ editing: null, editingIsNew: false });
    },

    /** 删除条目 → 生成 delete 操作（服务端墓碑） */
    deleteItem: function (e) {
        var that = this;
        var id = e.currentTarget.dataset.id;
        if (!id) return;
        wx.showModal({
            title: '删除条目',
            content: '确定删除这一条吗？不会影响其他成员已经填写的内容。',
            success: function (r) {
                if (!r.confirm) return;
                that.commitOps([{ opId: codocApi.opId(), kind: 'delete', item: { id: id } }]);
            },
        });
    },

    /**
     * 提交操作：先乐观更新本地视图，再调云端 sync。
     * 失败进入待发队列，由轮询自动重发（幂等）。
     */
    commitOps: function (ops) {
        var that = this;
        // 1) 乐观更新本地显示
        var items = (this.data.items || []).slice();
        ops.forEach(function (op) {
            if (op.kind === 'delete') {
                items = items.filter(function (it) { return it.id !== op.item.id; });
            } else {
                var idx = items.findIndex(function (it) { return it.id === op.item.id; });
                var row = Object.assign({}, op.item, { editor: '我', _local: true });
                if (idx >= 0) items[idx] = row;
                else items.push(row);
            }
        });
        this.setData({ items: items });

        // 2) 有提交在飞 → 排队
        if (this.data.busy) {
            this._pending = this._pending.concat(ops);
            this.setData({ syncMsg: '已排队，正在同步…' });
            return;
        }

        // 3) 立即提交
        this.setData({ busy: true, syncMsg: '正在同步…' });
        codocApi.sync(this.data.docId, ops).then(function (res) {
            that._pending = [];
            that.applyView(res.data || {});
            that.setData({ busy: false, syncMsg: '已同步给同行成员' });
        }).catch(function (e) {
            that._pending = that._pending.concat(ops);
            that.setData({ busy: false, syncMsg: '暂未联网，改动已本地保存，将自动重试' });
        });
    },

    /** 改标题（仅创建者） */
    renameTitle: function () {
        var that = this;
        if (!this.data.isOwner) return;
        wx.showModal({
            title: '修改行程标题',
            editable: true,
            content: this.data.doc ? this.data.doc.title : '',
            success: function (r) {
                if (!r.confirm || !r.content) return;
                var t = String(r.content).trim().slice(0, 60);
                if (!t) return;
                codocApi.rename(that.data.docId, t).then(function () {
                    that.pollOnce();
                }).catch(function (e) {
                    wx.showToast({ title: e.message, icon: 'none' });
                });
            },
        });
    },

    /** 邀请好友加入编辑（仅创建者，picker 选择） */
    onInvitePick: function (e) {
        var idx = Number(e.detail.value);
        var f = (this.data.inviteFriends || [])[idx];
        if (!f || !f.openid) return;
        var that = this;
        codocApi.invite(this.data.docId, [f.openid]).then(function (res) {
            that.applyView(res.data || {});
            wx.showToast({ title: '已邀请 ' + (f.name || '好友'), icon: 'success' });
        }).catch(function (err) {
            wx.showToast({ title: err.message, icon: 'none' });
        });
    },

    /** 移除成员（仅创建者） */
    removeMember: function (e) {
        var openid = e.currentTarget.dataset.openid;
        var name = e.currentTarget.dataset.name || '该成员';
        var that = this;
        wx.showModal({
            title: '移除成员',
            content: '确定移除「' + name + '」吗？移除后对方将无法继续编辑。',
            success: function (r) {
                if (!r.confirm) return;
                codocApi.removeMember(that.data.docId, openid).then(function (res) {
                    that.applyView(res.data || {});
                }).catch(function (err) {
                    wx.showToast({ title: err.message, icon: 'none' });
                });
            },
        });
    },

    /** 退出编辑（创建者不可） */
    leaveDoc: function () {
        var that = this;
        wx.showModal({
            title: '退出协同编辑',
            content: '退出后将无法继续编辑这份行程，确定吗？',
            success: function (r) {
                if (!r.confirm) return;
                codocApi.leave(that.data.docId).then(function () {
                    wx.navigateBack();
                }).catch(function (err) {
                    wx.showToast({ title: err.message, icon: 'none' });
                });
            },
        });
    },

    /** 手动立即刷新 */
    manualRefresh: function () {
        var that = this;
        this.stopPoll();
        codocApi.get(this.data.docId).then(function (res) {
            that.applyView(res.data || {});
            that.setData({ errMsg: '' });
            that.flushPending();
            that.startPoll();
            wx.showToast({ title: '已同步', icon: 'success' });
        }).catch(function (e) {
            that.startPoll();
            wx.showToast({ title: e.message, icon: 'none' });
        });
    },

    goBack: function () {
        wx.navigateBack();
    },
});
