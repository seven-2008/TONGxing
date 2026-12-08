/* ============================================================
   同行 · PWA 安装支持
   - 注册 Service Worker（离线可用）
   - 支持安装时显示「安装到桌面」按钮
   - iOS 无安装事件时给出添加到主屏幕指引
   ============================================================ */
(function () {
  'use strict';

  const isSecure = location.protocol === 'https:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  if (!isSecure) return;

  /* ---------- 注册 Service Worker ---------- */
  if ('serviceWorker' in navigator) {
    /* 老访客：新 SW 接管后自动刷新一次，避免看到旧版本页面 */
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return;
      reloading = true;
      location.reload();
    });

    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js', { scope: './', updateViaCache: 'none' })
        .then(reg => { if (reg && reg.update) reg.update().catch(() => {}); })
        .catch(() => { /* 注册失败不影响正常使用 */ });
    });
  }

  /* ---------- 安装按钮 ---------- */
  let deferredPrompt = null;
  let btn = null;

  function isStandalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      window.navigator.standalone === true;
  }

  function makeBtn(text, onClick) {
    if (btn) btn.remove();
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pwa-install';
    btn.innerHTML = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg><span>' + text + '</span>';
    btn.addEventListener('click', onClick);
    document.body.appendChild(btn);
    return btn;
  }

  function showInstallBtn() {
    if (isStandalone() || btn) return;
    makeBtn('安装到桌面', async () => {
      if (!deferredPrompt) return;
      btn.disabled = true;
      deferredPrompt.prompt();
      try {
        const choice = await deferredPrompt.userChoice;
        if (choice && choice.outcome === 'accepted' && btn) btn.remove();
      } catch (e) { /* 用户取消不处理 */ }
      deferredPrompt = null;
      if (btn) btn.disabled = false;
    });
  }

  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredPrompt = e;
    showInstallBtn();
  });

  window.addEventListener('appinstalled', () => {
    if (btn) { btn.remove(); btn = null; }
  });

  /* ---------- iOS：没有安装事件，给出手动指引 ---------- */
  function isiOS() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  if (isiOS() && !isStandalone() && navigator.standalone !== true) {
    const tip = makeBtn('添加到主屏幕', () => {
      const root = document.getElementById('modalRoot');
      const html = '<div class="modal" role="dialog" aria-modal="true">' +
        '<h3>添加到主屏幕</h3>' +
        '<p>在 Safari 底部点「分享」按钮，选择「添加到主屏幕」，即可像 App 一样全屏打开同行。</p>' +
        '<div class="modal-foot"><button class="btn primary" id="pwaTipClose">知道了</button></div></div>';
      if (root) {
        root.hidden = false;
        root.innerHTML = html;
        const close = document.getElementById('pwaTipClose');
        if (close) close.addEventListener('click', () => { root.hidden = true; root.innerHTML = ''; });
      }
    });
    tip.classList.add('pwa-install-tip');
  }
})();
