/* ============================================================
   同行 · 登录 / 注册模块（后端角色负责）
   ------------------------------------------------------------
   三条登录路径：
   1) 用户名密码：本机 SHA-256 加盐哈希存储，仅用于原型演示；
      正式环境必须由后端认证，切勿用本机哈希替代真实鉴权。
   2) 微信授权：已接入真实云 SDK（window.cloud.auth.signInWithOAuth），
      OAuth 回调经 handleWechatWebCallback 换取会话。
   3) 扫码 / 分享二维码：展示线上地址二维码，借微信原生查看器识别。

   平台限制（重要）：开放平台应用仅开通「扫码授权」，快捷登录会返回
   微信错误码 10057（此应用仅支持扫一扫登录）。手机微信内置浏览器内
   点击授权不跳转，就地显示替代方式（见 startWechatQrLogin）。
   ============================================================ */
(function () {
  'use strict';

  const USERS_KEY = 'tongxing-users-v1';
  const SESSION_KEY = 'tongxing-session-v1';
  const GUEST_KEY = 'tongxing-guest';

  function setGuest(on) {
    try {
      if (on) sessionStorage.setItem(GUEST_KEY, '1');
      else { sessionStorage.removeItem(GUEST_KEY); localStorage.removeItem(GUEST_KEY); }
    } catch (e) { /* 存储不可用时忽略 */ }
  }
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* 线上正式地址（必须带 sharecode，否则被门禁拦截返回 403）。
     微信授权只对已发布域名开放；file:// 与本机 localhost 都会被微信拒绝，
     故本机打开时需提前提示用户改用密码登录或线上地址。 */
  const PUBLISHED_URL = 'https://tongxing-travel-47718.app.workbuddy.host/?sharecode=LG4LQVMF3L';
  /** 判定当前是否处于可授权的线上域名（https + *.app.workbuddy.host） */
  const isPublishedOrigin = () => location.protocol === 'https:' &&
    /(^|\.)app\.workbuddy\.host$/i.test(location.hostname);

  function toast(msg) {
    const root = $('#toastRoot');
    if (!root) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `<svg class="ico"><use href="#a-check"/></svg><span>${esc(msg)}</span>`;
    root.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateX(14px)'; setTimeout(() => el.remove(), 260); }, 2600);
  }

  function openModal({ title, body, confirmText = '我知道了', onConfirm }) {
    const root = $('#modalRoot');
    if (!root) return;
    root.hidden = false;
    root.innerHTML = `<div class="modal" role="dialog" aria-modal="true">
      <h3>${esc(title)}</h3><p>${esc(body)}</p>
      <div class="modal-foot"><button class="btn" data-auth-action="close-modal">关闭</button><button class="btn primary" data-auth-action="modal-confirm">${esc(confirmText)}</button></div>
    </div>`;
    root._onConfirm = onConfirm || null;
  }

  function closeModal() {
    const root = $('#modalRoot');
    if (!root) return;
    root.hidden = true;
    root.innerHTML = '';
    root._onConfirm = null;
  }

  function readUsers() {
    try {
      const raw = localStorage.getItem(USERS_KEY);
      const users = raw ? JSON.parse(raw) : {};
      return users && typeof users === 'object' ? users : {};
    } catch (e) { return {}; }
  }

  function writeUsers(users) {
    try { localStorage.setItem(USERS_KEY, JSON.stringify(users)); } catch (e) { /* 存储不可用时降级 */ }
  }

  function makeSalt() {
    try {
      const a = new Uint8Array(12);
      window.crypto.getRandomValues(a);
      return Array.from(a).map(b => b.toString(16).padStart(2, '0')).join('');
    } catch (e) {
      return Math.random().toString(36).slice(2) + Date.now().toString(36);
    }
  }

  async function hashPassword(password, salt) {
    const text = salt + ':' + password;
    try {
      if (!window.crypto || !window.crypto.subtle || !window.TextEncoder) throw new Error('fallback');
      const data = new TextEncoder().encode(text);
      const buf = await window.crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    } catch (e) {
      // 非安全上下文下的演示降级；仅用于原型，不能替代真实密码学哈希
      let h = 2166136261;
      for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
      return 'demo-' + (h >>> 0).toString(16);
    }
  }

  function setSession(user, remember) {
    const session = Object.assign({}, user, {
      loginAt: Date.now(),
      expiresAt: Date.now() + (remember ? 7 * 86400000 : 86400000)
    });
    try {
      localStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(SESSION_KEY);
      (remember ? localStorage : sessionStorage).setItem(SESSION_KEY, JSON.stringify(session));
    } catch (e) { /* 存储不可用时不阻塞演示 */ }
    setGuest(false);   // 正式登录后退出访客态
  }

  function getSession() {
    let raw = null;
    try { raw = localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY); } catch (e) { return null; }
    if (!raw) return null;
    try {
      const s = JSON.parse(raw);
      if (!s || typeof s !== 'object') return null;
      if (s.expiresAt && s.expiresAt < Date.now()) { clearSession(); return null; }
      return s;
    } catch (e) { return null; }
  }

  function clearSession() {
    try { localStorage.removeItem(SESSION_KEY); sessionStorage.removeItem(SESSION_KEY); } catch (e) { /* noop */ }
    setGuest(false);
  }

  function goToLogin() {
    window.location.href = 'login.html';
  }

  function goToApp() {
    window.location.href = 'index.html';
  }

  /* ---------------- 登录 / 注册页面 ---------------- */
  let mode = 'login';

  function showError(msg) {
    const el = $('#authError');
    if (!el) return;
    el.textContent = msg;
    el.hidden = !msg;
  }

  function setMode(next) {
    if (next === 'forgot') {
      openModal({
        title: '找回密码',
        body: '当前为高保真原型，账号仅保存在本机，暂不支持真实找回。你可以记住原密码，或使用其他用户名重新注册。正式版将通过绑定邮箱 / 手机号由后端找回。',
        confirmText: '知道了'
      });
      return;
    }
    if (next === 'back') next = 'login';
    mode = next;
    const isExternal = mode === 'wechat' || mode === 'qr';
    $$('#authTabs [data-auth-mode]').forEach(b => b.classList.toggle('on', b.dataset.authMode === mode));
    $('#authTabs').hidden = isExternal;
    $('#authForm').hidden = isExternal;
    $('#wechatPanel').hidden = mode !== 'wechat';
    $('#qrPanel').hidden = mode !== 'qr';
    $('#registerConfirm').hidden = mode !== 'register';
    $('#authOptions').hidden = mode === 'register';
    $('#authTitle').textContent = mode === 'register' ? '创建你的同行账号' : mode === 'wechat' ? '微信授权登录' : mode === 'qr' ? '扫码登录' : '欢迎回来';
    $('#authSubtitle').textContent = mode === 'register' ? '注册后即可同步你的计划、灵感与协作记录' : mode === 'wechat' ? '跳转微信授权页，获取昵称与头像' : mode === 'qr' ? '由微信提供授权页面 · 扫码确认后返回应用' : '登录后继续你的旅行计划';
    $('#authSubmit span').textContent = mode === 'register' ? '注册并登录' : '登录';
    $('#password').autocomplete = mode === 'register' ? 'new-password' : 'current-password';
    showError('');
    if (mode === 'qr') renderQr();
  }

  function renderQr() {
    const box = $('#qrCode');
    if (!box) return;
    box.innerHTML = '<div class="qr-wait"><svg class="ico"><use href="#a-qr"/></svg><b>微信授权页展示二维码</b><span>点击下方按钮跳转微信<br>用手机扫码确认</span></div>';
  }

  function setSubmitting(btn, text) {
    if (!btn) return () => {};
    const old = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span>${esc(text)}</span>`;
    return () => { btn.disabled = false; btn.innerHTML = old; };
  }

  async function simulateLogin(btn, text, user) {
    const restore = setSubmitting(btn, text);
    await new Promise(resolve => setTimeout(resolve, 750));
    setSession(user, true);
    toast(`欢迎，${user.nickname}`);
    setTimeout(goToApp, 350);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (mode !== 'login' && mode !== 'register') return;
    showError('');
    const username = $('#username').value.trim();
    const password = $('#password').value;
    const password2 = $('#password2').value;
    const remember = $('#remember').checked;

    if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) { showError('用户名需为 3-20 位字母、数字或下划线'); return; }
    if (password.length < 6) { showError('密码至少需要 6 位'); return; }
    if (mode === 'register' && password !== password2) { showError('两次输入的密码不一致'); return; }

    const users = readUsers();
    const submit = $('#authSubmit');
    const restore = setSubmitting(submit, mode === 'register' ? '正在创建账号…' : '正在登录…');
    try {
      if (mode === 'register') {
        if (users[username]) { showError('该用户名已存在，请直接登录或换一个用户名'); return; }
        const salt = makeSalt();
        const hash = await hashPassword(password, salt);
        users[username] = { username, nickname: username, salt, hash, createdAt: Date.now() };
        writeUsers(users);
        setSession({ username, nickname: username, avatar: username.charAt(0).toUpperCase(), method: 'password' }, remember);
        toast('账号创建成功，欢迎加入同行');
      } else {
        const user = users[username];
        if (!user) { showError('用户名或密码不正确'); return; }
        const hash = await hashPassword(password, user.salt);
        if (hash !== user.hash) { showError('用户名或密码不正确'); return; }
        setSession({ username, nickname: user.nickname || username, avatar: (user.nickname || username).charAt(0).toUpperCase(), method: 'password' }, remember);
        toast(`欢迎回来，${user.nickname || username}`);
      }
      setTimeout(goToApp, 400);
    } catch (err) {
      showError('操作未完成，请稍后重试');
    } finally {
      restore();
    }
  }

  /* 手机微信内置浏览器判定（含 MicroMessenger 且移动端 UA） */
  function inWeChatMobile() {
    return /MicroMessenger/i.test(navigator.userAgent) && /Mobile/i.test(navigator.userAgent);
  }

  /* 网址二维码：优先用静态 PNG（微信内置浏览器只对真实图片地址弹长按菜单），
     加载失败才退回本地生成的 data URL（file:// 等场景的兜底）。
     点二维码 = 新窗口打开原始图片：微信会交给原生图片查看器，长按识别/保存必然可用，
     且用 <a> 锚点导航，不受弹窗拦截影响。 */
  function renderShareQr() {
    const img = document.getElementById('shareQr');
    const link = document.getElementById('shareQrLink');
    const block = document.getElementById('shareQrBlock');
    if (!img || !block) return;
    const show = () => { block.hidden = false; };
    img.addEventListener('load', show);
    img.addEventListener('error', () => {
      if (typeof qrcode !== 'function') return;
      try {
        const qr = qrcode(0, 'M');
        qr.addData(PUBLISHED_URL);
        qr.make();
        img.src = qr.createDataURL(6, 8);
        if (link) link.href = img.src;
        show();
      } catch (e) { /* 二维码生成失败就保持隐藏，不影响登录 */ }
    });
    img.src = 'icons/qr-link.png?v=20261208-1';
    img.alt = '同行旅行助手线上地址二维码';
    img.addEventListener('click', () => { toast('长按大图即可识别或保存'); });
  }

  function initAuthPage() {
    const form = $('#authForm');
    if (!form) return;
    if (getSession()) { goToApp(); return; }   // 已登录则直接进入应用，不再停在登录页
    /* 本机打开时提前说明微信登录不可用，避免点下去才报错 */
    const localHint = $('#localHint');
    if (localHint && !isPublishedOrigin()) localHint.hidden = false;
    renderShareQr();
    if (inWeChatMobile() && isPublishedOrigin()) {
      const hint = document.getElementById('wxMobileHint');
      if (hint) hint.hidden = false;
    }
    setMode('login');
    form.addEventListener('submit', handleSubmit);
    $('#togglePassword').addEventListener('click', () => {
      const input = $('#password');
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      $('#togglePassword use').setAttribute('href', show ? '#a-eye-off' : '#a-eye');
      $('#togglePassword').setAttribute('aria-label', show ? '隐藏密码' : '显示密码');
    });
    document.addEventListener('click', e => {
      const modeBtn = e.target.closest('[data-auth-mode]');
      if (modeBtn) { setMode(modeBtn.dataset.authMode); return; }
      const act = e.target.closest('[data-auth-action]');
      if (!act) {
        if (!e.target.closest('.modal')) closeModal();
        return;
      }
      switch (act.dataset.authAction) {
        case 'guest': break;   // 已取消「先逛逛」游客模式：忽略该动作，强制登录
        case 'close-modal': closeModal(); break;
        case 'modal-confirm': {
          const root = $('#modalRoot');
          const fn = root && root._onConfirm;
          closeModal();
          if (fn) fn();
          break;
        }
        case 'qr-refresh': renderQr(); toast('已刷新演示二维码内容'); break;
        case 'qr-confirm':
          startWechatQrLogin(act);
          break;
        case 'wechat-confirm':
          startWechatQrLogin(act);
          break;
        case 'copy-link':
          copyPublishedLink(act);
          break;
      }
    });
  }

  /* 复制线上链接：clipboard API 失败时退回 execCommand（微信内置浏览器兼容） */
  function copyPublishedLink(btn) {
    const done = document.getElementById('copyLinkDone');
    const flash = ok => {
      if (!ok) { toast('复制失败，请手动输入线上地址'); return; }
      toast('线上链接已复制');
      if (done) { done.hidden = false; setTimeout(() => { done.hidden = true; }, 2000); }
    };
    const fallback = () => {
      try {
        const ta = document.createElement('textarea');
        ta.value = PUBLISHED_URL;
        ta.style.cssText = 'position:fixed;opacity:0;top:-999px';
        document.body.appendChild(ta);
        ta.focus(); ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        flash(ok);
      } catch (e) { flash(false); }
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(PUBLISHED_URL).then(() => flash(true), fallback);
    } else fallback();
  }

  /* ---------------- 退出登录 ---------------- */
  let userMenuEl = null;
  let sidebarLogoutMounted = false;

  function closeUserMenu() {
    if (!userMenuEl) return;
    userMenuEl.remove();
    userMenuEl = null;
    if (typeof document.removeEventListener === 'function') document.removeEventListener('click', onDocClick, true);
  }

  function onDocClick(e) {
    if (!userMenuEl) return;
    if (userMenuEl.contains(e.target) || e.target.closest('#userChip')) return;
    closeUserMenu();
  }

  function logoutNow() {
    closeUserMenu();
    const finish = () => { clearSession(); window.location.replace('login.html'); };
    const cloudAuth = window.cloud && window.cloud.auth;
    if (cloudAuth && typeof cloudAuth.signOut === 'function') {
      Promise.resolve(cloudAuth.signOut()).catch(() => {}).then(finish, finish);
    } else {
      finish();
    }
  }

  function askLogout() {
    closeUserMenu();
    if (typeof window.openModal === 'function') {
      window.openModal({
        title: '退出登录',
        body: '确定退出当前账号吗？本机保存的行程编辑不会丢失，下次登录还能继续。',
        confirmText: '退出并返回登录页',
        onConfirm: logoutNow
      });
    } else if (window.confirm('确定退出当前账号吗？')) {
      logoutNow();
    }
  }

  function switchAccount() {
    closeUserMenu();
    clearSession();
    window.location.replace('login.html');
  }

  function openUserMenu(chip, info) {
    if (userMenuEl) { closeUserMenu(); return; }
    const menu = document.createElement('div');
    menu.className = 'user-menu';
    menu.innerHTML = `
      <div class="user-menu-head">
        <span class="av">${esc(String(info.name || '旅').charAt(0))}</span>
        <div><b>${esc(info.name || '旅行者')}</b><small>${esc(info.desc || '已登录')}</small></div>
      </div>
      <button type="button" class="user-menu-item" data-user-menu="logout"><svg class="ico"><use href="#i-x"/></svg><span>退出登录</span></button>
      <button type="button" class="user-menu-item" data-user-menu="switch"><svg class="ico"><use href="#i-users"/></svg><span>切换账号</span></button>`;
    chip.appendChild(menu);
    userMenuEl = menu;
    setTimeout(() => document.addEventListener('click', onDocClick, true), 0);
    menu.addEventListener('click', e => {
      const item = e.target.closest('[data-user-menu]');
      if (!item) return;
      e.stopPropagation();
      if (item.dataset.userMenu === 'logout') askLogout();
      else switchAccount();
    });
  }

  function mountSidebarLogout() {
    if (sidebarLogoutMounted) return;
    const foot = document.querySelector('.sidebar-foot');
    if (!foot) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'sidebarLogout';
    btn.className = 'saved-chip logout-chip';
    btn.title = '退出登录并返回登录页';
    btn.innerHTML = '<svg class="ico"><use href="#i-x"/></svg><span>退出登录</span>';
    btn.addEventListener('click', askLogout);
    foot.insertBefore(btn, foot.firstChild);
    sidebarLogoutMounted = true;
  }

  function bindUserUi(chip, info) {
    chip.classList.add('clickable');
    chip.title = `已登录：${info.name}（点击查看账号操作）`;
    chip.addEventListener('click', e => {
      if (e.target.closest('#logoutBtn')) return;
      openUserMenu(chip, info);
    });
    const logout = $('#logoutBtn');
    if (logout) logout.addEventListener('click', e => { e.stopPropagation(); askLogout(); });
    mountSidebarLogout();
  }

  /* ---------------- 应用内登录状态 ---------------- */
  function initAppAuth() {
    const entry = $('#authEntry');
    const chip = $('#userChip');
    if (!entry || !chip) return;
    const session = getSession();
    if (session) {
      entry.hidden = true;
      chip.hidden = false;
      const av = chip.querySelector('.av');
      const name = chip.querySelector('#userName');
      if (av) av.textContent = session.avatar || String(session.nickname || '旅').charAt(0);
      if (name) name.textContent = session.nickname || session.username;
      bindUserUi(chip, {
        name: session.nickname || session.username,
        desc: session.method === 'wechat' ? '微信登录' : '本机账号'
      });
    } else {
      entry.hidden = false;
      chip.hidden = true;
    }
  }

  /**
   * 发起微信授权登录（绿按钮 / 微信面板确认按钮共用入口）。
   * 决策顺序：
   *   1) 手机微信内 → 平台仅支持扫一扫，跳过跳转，就地显示 wxMobileHint；
   *   2) 非线上域名 → 提示改用密码登录或打开线上地址；
   *   3) SDK 未加载 → 提示刷新；
   *   4) 正常 → 调 signInWithOAuth 跳转到微信授权页。
   * @param {HTMLElement} btn 触发按钮，用于提交中禁用态
   */
  async function startWechatQrLogin(btn) {
    /* 手机微信内：平台应用在开放平台为「仅支持扫一扫登录」(微信错误码10057)，
       授权页只会出二维码而手机无法自扫，跳过去是死路——就地给出替代方式 */
    if (inWeChatMobile()) {
      const hint = document.getElementById('wxMobileHint');
      if (hint) hint.hidden = false;
      toast('手机微信内暂只支持扫码授权，已为你显示替代方式');
      return;
    }
    /* 先判断环境：本机打开时无论 SDK 是否加载成功，都给出准确原因 */
    if (!isPublishedOrigin()) {
      const online = PUBLISHED_URL;
      const msg = '微信登录只能在发布后的网址使用，本机打开（file:// 或 localhost）会被微信拒绝授权。请改用密码登录，或打开线上地址：' + online;
      showError(msg);
      toast('微信登录需在线上网址使用');
      openModal({
        title: '微信登录需要在线上网址使用',
        body: '当前是直接打开的文件（file://）或本地预览，微信只对已发布域名授权。可以先用上方密码登录 / 注册，或打开线上地址：' + online,
        confirmText: '知道了'
      });
      return;
    }
    if (!window.cloud || !window.cloud.auth) {
      const msg = '登录服务未加载，请刷新页面后重试';
      showError(msg);
      toast(msg);
      return;
    }
    const restore = setSubmitting(btn, '正在打开微信…');
    try {
      const { data, error } = await window.cloud.auth.signInWithOAuth({
        provider: 'wechat',
        redirectTo: window.location.origin
      });
      if (error) {
        showError(error.message);
        toast('微信登录未完成，请稍后重试');
        restore();
        return;
      }
      if (data && data.url) window.location.assign(data.url);
      else restore();
    } catch (err) {
      showError('微信扫码登录暂不可用，请稍后重试');
      toast('微信扫码登录暂不可用');
      restore();
    }
  }

  function showCloudUser(user) {
    const entry = $('#authEntry');
    const chip = $('#userChip');
    if (!entry || !chip) return;
    const nickname = (user && (user.name || user.nickname)) || '微信用户';
    entry.hidden = true;
    chip.hidden = false;
    const av = chip.querySelector('.av');
    const name = chip.querySelector('#userName');
    if (av) av.textContent = (user && user.avatarUrl) ? '' : nickname.charAt(0);
    if (name) name.textContent = nickname;
    bindUserUi(chip, { name: nickname, desc: '微信登录' });
  }

  async function initCloudAuth() {
    const url = new URL(window.location.href);
    const hasCode = url.searchParams.has('code');
    const hasError = url.searchParams.has('error');

    if (window.cloud && window.cloud.auth && (hasCode || hasError)) {
      const { data: session, error } = await window.cloud.auth.handleWechatWebCallback.call(window.cloud.auth);
      if (error) showError(error.message);
      if (session) {
        for (const key of ['code', 'state', 'provider', 'error', 'error_description']) url.searchParams.delete(key);
        history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
        showCloudUser(session.user);
        return;
      }
    }

    if (window.cloud && window.cloud.auth) {
      const { data: session, error } = await window.cloud.auth.getSession();
      if (!error && session) { showCloudUser(session.user); return; }
    }

    initAppAuth();
    // 强制登录：第一屏没有登录态就一律回到登录页（不再保留游客旁路）
    if (!getSession()) goToLogin();
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (document.body.dataset.page === 'app') initCloudAuth();
    else initAuthPage();
  });
})();
