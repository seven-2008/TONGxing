/* ============================================================
   同行 · 同行好友（加好友功能）
   - 身份：8 位「同行号」，本机保存；云端按同行号收发好友申请
   - 数据：云数据库 RPC（tx_profiles / tx_requests / tx_friendships）
   - 边界：同行号即身份凭证，仅在已发布网址可用（本机 Origin 会被拒绝）
   ============================================================ */
(function () {
  'use strict';

  const FX_KEY = 'tongxing-fx-v1';
  const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 去掉易混淆的 I L O 0 1
  const fx = {
    code: '', name: '旅行者', emoji: '🧳',
    data: { loaded: false, err: null, incoming: [], outgoing: [], friends: [] },
    sending: false
  };

  /* ---------- 身份 ---------- */
  function randomCode() {
    let s = '';
    const g = () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
    s = g() + g() + g() + g() + '-' + g() + g() + g() + g();
    return s;
  }

  function readIdentity() {
    try {
      const raw = localStorage.getItem(FX_KEY);
      if (raw) {
        const v = JSON.parse(raw);
        if (v && typeof v.code === 'string' && v.code.length >= 4) return v;
      }
    } catch (e) { /* 存储不可用 */ }
    const v = { code: randomCode(), name: '旅行者', emoji: '🧳' };
    saveIdentity(v);
    return v;
  }

  function saveIdentity(v) {
    fx.code = v.code; fx.name = v.name || '旅行者'; fx.emoji = v.emoji || '🧳';
    try { localStorage.setItem(FX_KEY, JSON.stringify({ code: fx.code, name: fx.name, emoji: fx.emoji })); } catch (e) { /* 忽略 */ }
  }

  function currentNickname() {
    const el = document.getElementById('userName');
    const t = el && el.textContent ? el.textContent.trim() : '';
    return (t && t !== '未登录') ? t : fx.name;
  }

  function ensureIdentity() {
    const saved = readIdentity();
    saveIdentity({ code: saved.code, name: currentNickname() || saved.name, emoji: saved.emoji || '🧳' });
    return fx;
  }

  /* ---------- 云端访问 ---------- */
  function db() {
    const c = window.cloud;
    return (c && c.database && typeof c.database.rpc === 'function') ? c.database : null;
  }

  function published() {
    return location.protocol === 'https:' && /(^|\.)app\.workbuddy\.host$/i.test(location.hostname);
  }

  async function rpc(fn, params) {
    const d = db();
    if (!d) return { data: null, error: { message: '云服务未加载' } };
    try {
      return await d.rpc(fn, params);
    } catch (e) {
      return { data: null, error: { message: e && e.message ? e.message : '网络错误' } };
    }
  }

  async function syncProfile() {
    ensureIdentity();
    const { error } = await rpc('tx_profile_upsert', { p_code: fx.code, p_name: fx.name, p_emoji: fx.emoji });
    return error;
  }

  async function loadAll() {
    if (!db()) {
      fx.data = { loaded: true, err: 'offline', incoming: [], outgoing: [], friends: [] };
      return;
    }
    const pErr = await syncProfile();
    if (pErr) {
      fx.data = { loaded: true, err: pErr.message || '同步失败', incoming: [], outgoing: [], friends: [] };
      refreshBadge();
      return;
    }
    const [inc, out, fr] = await Promise.all([
      rpc('tx_friend_incoming', { p_code: fx.code }),
      rpc('tx_friend_outgoing', { p_code: fx.code }),
      rpc('tx_friend_list', { p_code: fx.code })
    ]);
    fx.data = {
      loaded: true,
      err: null,
      incoming: Array.isArray(inc.data) ? inc.data : [],
      outgoing: Array.isArray(out.data) ? out.data : [],
      friends: Array.isArray(fr.data) ? fr.data : [],
      reqErr: (inc.error || out.error || fr.error) ? ((inc.error || out.error || fr.error).message) : null
    };
    refreshBadge();
  }

  function refreshBadge() {
    const badge = document.querySelector('.nav-item[data-view="friends"] .nav-badge');
    if (!badge) return;
    const n = fx.data.incoming.length;
    badge.textContent = n > 0 ? n : '';
    badge.hidden = !(n > 0);
  }

  /* ---------- 视图 ---------- */
  function fmtTime(t) {
    try {
      const d = new Date(t);
      return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    } catch (e) { return ''; }
  }

  function emptyLine(text) {
    return `<div class="fx-empty">${esc(text)}</div>`;
  }

  function renderFriends() {
    ensureIdentity();
    // 异步刷新：渲染壳后拉数据，回到本视图时更新
    if (!fx.data.loaded) {
      loadAll().then(() => { if (state.view === 'friends') render(); });
    }
    const d = fx.data;
    const notOnline = !published() || !db();

    const incomingHtml = d.incoming.length
      ? d.incoming.map(r => `
        <div class="fx-row">
          <span class="fx-av">${esc((r.from_name || '旅')[0])}</span>
          <span class="fx-info"><b>${esc(r.from_name || '旅行者')}</b><small>${esc(r.from_code)} · ${esc(fmtTime(r.created_at))}</small></span>
          <span class="fx-ops">
            <button class="btn primary sm" data-action="fx-accept" data-id="${r.id}">同意</button>
            <button class="btn sm" data-action="fx-decline" data-id="${r.id}">拒绝</button>
          </span>
        </div>`).join('')
      : emptyLine('暂无收到的申请');

    const outgoingHtml = d.outgoing.length
      ? d.outgoing.map(r => `
        <div class="fx-row slim">
          <span class="fx-av ghost">${esc(r.to_code[0])}</span>
          <span class="fx-info"><b>${esc(r.to_code)}</b><small>${esc(fmtTime(r.created_at))}</small></span>
          <span class="chip amber">等待对方确认</span>
        </div>`).join('')
      : '';

    const friendsHtml = d.friends.length
      ? d.friends.map(f => `
        <div class="fx-row">
          <span class="fx-av">${esc(f.emoji || '🧳')}</span>
          <span class="fx-info"><b>${esc(f.name || '旅行者')}</b><small>${esc(f.code)}${f.since ? ' · ' + esc(fmtTime(f.since)) + ' 成为好友' : ''}</small></span>
          <span class="fx-ops"><button class="btn sm danger-ghost" data-action="fx-remove" data-code="${esc(f.code)}">删除</button></span>
        </div>`).join('')
      : emptyLine('还没有好友。把你的同行号发给同行的人，或输入对方的同行号，确认后即可互相看到「同行好友」。');

    const errCard = (d.err === 'offline' || notOnline)
      ? `<div class="fx-note warn">好友数据保存在云端，需要用已发布的网址访问才能收发申请。本机预览时只能查看同行号。<a href="https://tongxing-travel-47718.app.workbuddy.host/?sharecode=LG4LQVMF3L" target="_blank" rel="noopener">打开线上版 →</a></div>`
      : d.err
        ? `<div class="fx-note warn">云端暂时不可用：${esc(d.err)}</div>`
        : (d.reqErr ? `<div class="fx-note warn">部分数据加载失败：${esc(d.reqErr)}</div>` : '');

    return `
    <div class="page-head">
      <div><h1>同行好友</h1><p>我的旅程 / 用「同行号」找到一起旅行的人 —— 申请需对方确认，双方都确认后成为好友</p></div>
      <div class="head-actions">${tag('云端同步 · 申请确认')}</div>
    </div>

    <div class="fx-grid">
      <div class="fx-card fx-me">
        <div class="fx-me-head"><span class="fx-av big">${esc(fx.emoji)}</span>
          <div><small>我的同行号</small><b class="fx-code">${esc(fx.code)}</b></div>
          <button class="btn sm" data-action="fx-copy">${ico('check', 'sm')} 复制</button>
        </div>
        <p class="tiny muted">同行号就是你在同行的身份：发给想一起旅行的人；也用它输入别人的号来加好友。请只把它给认识的人。</p>
      </div>

      <div class="fx-card fx-add">
        <h3>${ico('route', 'sm')} 添加好友</h3>
        <div class="fx-add-row">
          <input id="fxCodeInput" maxlength="9" placeholder="输入对方同行号，如 AB2C-4D5E" autocomplete="off" />
          <button class="btn primary" data-action="fx-send" ${fx.sending || notOnline ? 'disabled' : ''}>${fx.sending ? '发送中…' : '发送申请'}</button>
        </div>
        ${d.outgoing.length ? `<div class="fx-sub"><small class="muted">已发出、等待确认的申请</small>${outgoingHtml}</div>` : ''}
      </div>

      <div class="fx-card fx-in">
        <h3>${ico('bell', 'sm')} 收到的申请 ${d.incoming.length ? `<span class="chip amber">${d.incoming.length}</span>` : ''}</h3>
        ${incomingHtml}
      </div>

      <div class="fx-card fx-list">
        <h3>${ico('users', 'sm')} 我的好友 <span class="chip gray">${d.friends.length}</span>
          <button class="btn sm refresh" data-action="fx-refresh" title="刷新">${ico('refresh', 'sm')} 刷新</button></h3>
        ${friendsHtml}
      </div>
    </div>
    ${errCard}
    <p class="tiny muted fx-foot">好友关系与申请记录保存在本应用的云端数据库；删除好友会同时断开双方的列表，且不会通知对方。</p>`;
  }

  /* ---------- 交互 ---------- */
  function normalizeCode(v) {
    return String(v || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 9);
  }

  async function sendRequest() {
    const input = document.getElementById('fxCodeInput');
    const to = normalizeCode(input && input.value);
    if (!to || to.length < 5) { toast('请输入完整的同行号'); return; }
    if (to === fx.code) { toast('这是你自己的同行号'); return; }
    fx.sending = true; render();
    ensureIdentity();
    const { data, error } = await rpc('tx_friend_send', { p_from_code: fx.code, p_from_name: fx.name, p_to_code: to });
    fx.sending = false;
    if (error) { toast('发送失败：' + (error.message || '请稍后再试')); render(); return; }
    toast(data || '已发送申请');
    fx.data.loaded = false;
    if (state.view === 'friends') { await loadAll(); render(); }
  }

  async function respond(id, accept) {
    const { data, error } = await rpc('tx_friend_respond', { p_req_id: Number(id), p_me_code: fx.code, p_accept: !!accept });
    if (error) { toast('操作失败：' + (error.message || '请稍后再试')); return; }
    toast(data || '已处理');
    fx.data.loaded = false;
    if (state.view === 'friends') { await loadAll(); render(); }
  }

  function removeFriend(code) {
    openModal({
      title: '删除好友',
      body: `将删除你与 ${code} 的好友关系，双方列表都会移除。此操作不会通知对方。`,
      confirmText: '确认删除',
      onConfirm: async () => {
        const { error } = await rpc('tx_friend_remove', { p_me_code: fx.code, p_peer_code: code });
        if (error) { toast('删除失败：' + (error.message || '请稍后再试')); return; }
        toast('已删除好友');
        fx.data.loaded = false;
        if (state.view === 'friends') { await loadAll(); render(); }
      }
    });
  }

  document.addEventListener('click', e => {
    const el = e.target.closest('[data-action^="fx-"]');
    if (!el) return;
    const a = el.dataset.action;
    if (a === 'fx-copy') {
      const t = fx.code;
      const done = () => toast('同行号已复制：' + t);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(t).then(done, () => { window.prompt('全选复制你的同行号：', t); });
      } else { window.prompt('全选复制你的同行号：', t); }
      return;
    }
    if (a === 'fx-send') { sendRequest(); return; }
    if (a === 'fx-accept') { respond(el.dataset.id, true); return; }
    if (a === 'fx-decline') { respond(el.dataset.id, false); return; }
    if (a === 'fx-remove') { removeFriend(el.dataset.code); return; }
    if (a === 'fx-refresh') { fx.data.loaded = false; render(); return; }
  });

  // 输入框回车直接发送
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    const el = e.target;
    if (el && el.id === 'fxCodeInput') { e.preventDefault(); sendRequest(); }
  });

  /* ---------- 注册为应用视图 ---------- */
  // VIEWS / RENDERERS / state 等是 app.js 的顶层 const（全局词法作用域），
  // 不挂在 window 上，因此用 typeof 守卫 + 裸标识符访问。
  let registered = false;
  try {
    if (typeof VIEWS === 'object' && typeof RENDERERS === 'object') {
      VIEWS.friends = { title: '同行好友', crumb: '我的旅程 / ' };
      RENDERERS.friends = renderFriends;
      registered = true;
    }
  } catch (e) { /* app.js 未加载时不注册 */ }
  if (registered) {
    window.addEventListener('load', () => {
      ensureIdentity();
      loadAll(); // 预取，用于侧边栏「收到的申请」徽标
    });
  }
})();
