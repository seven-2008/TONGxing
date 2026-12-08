/* WorkBuddy 云服务初始化：仅供网页版真实登录使用 */
(function () {
  'use strict';
  const ENDPOINT = 'https://tongxing-travel-47718.app.workbuddy.host';
  const OAUTH_RELAY_BASE_URL = 'https://www.workbuddy.cn/v2/as/genie-baas/oauth';
  const PUBLISHABLE_KEY = 'wbpk_QhKoGoPawEPAfnHGkIQL56_tw4FHiaetDtUvfHUiWA2RO9HFJzcT4QI';

  try {
    if (window.WorkBuddyCloud && typeof window.WorkBuddyCloud.createWorkBuddyCloud === 'function') {
      window.cloud = window.WorkBuddyCloud.createWorkBuddyCloud({
        endpoint: ENDPOINT,
        oauthRelayBaseUrl: OAUTH_RELAY_BASE_URL,
        publishableKey: PUBLISHABLE_KEY
      });
    } else {
      window.cloud = null;
    }
  } catch (err) {
    window.cloud = null;
  }
})();
