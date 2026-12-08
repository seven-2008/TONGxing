/* ============================================================
   同行 · 旅行协作助手 —— 交互逻辑
   ============================================================ */

const VIEWS = {
  home:       { title: '首页总览', crumb: '我的旅程 / ' },
  today:      { title: '今日计划', crumb: '我的旅程 / ' },
  inbox:      { title: '灵感归集', crumb: '我的旅程 / ' },
  history:    { title: '历史计划记录', crumb: '我的旅程 / ' },
  understand: { title: 'AI 理解', crumb: 'AI 工作台 / ' },
  plan:       { title: '行程生成', crumb: 'AI 工作台 / ' },
  alerts:     { title: '变化提醒', crumb: 'AI 工作台 / ' },
  confirm:    { title: '用户确认', crumb: 'AI 工作台 / ' },
  arch:       { title: '三层架构', crumb: '作品说明 / ' },
  tech:       { title: '技术路线', crumb: '作品说明 / ' }
};

const state = {
  view: 'home',
  tripId: 'new',        // new = 全新用户；custom = 自建旅程；hz / cd = 演示行程
  demoOn: false,        // 是否载入了演示数据（杭州 / 成都）
  customTrip: null,     // 用户自己创建的旅程数据
  dayIndex: 0,
  alertIndex: 0,
  selectedAlt: { a1: 'a1-o1', a2: 'a2-o1' },
  confirmed: false,
  feedback: '',
  loopStep: 1,
  shareType: 'chat',
  customsByTrip: { hz: [], cd: [] },
  editedByTrip: { hz: {}, cd: {} },
  addMode: 'manual',
  imagePreviews: [],
  recognition: null,
  inspByTrip: {},          // 灵感清单（含预制项副本），按行程隔离，可自由增删编辑
  inspPreviews: [],        // 灵感归集：截图授权后选中的照片
  inspRecognition: null,   // 灵感归集：AI 识别出的要点（预制解析演示）
  inspDraft: '',           // 灵感归集：分享输入框草稿
  live: {
    now: new Date(),
    weather: null,
    location: null,
    city: '',            // 当前所在城市（由定位反向解析得到）
    locating: false,
    watchId: null,
    geoError: '',
    alerts: [],          // 基于实时预报的天气预警规则提示
    extra: null          // 湿度 / 体感 / 风速等实时字段
  },
  manualPlace: null,     // 用户手动输入的地点 { name, admin, lat, lon, source }
  placeInput: '',
  placeError: '',
  querying: false,
  // 浏览器式多任务标签：今日计划 / 灵感归集各自独立，每个标签保留自己的草稿
  workTabs: {
    today: [{ id: 'today-main', kind: 'main', title: '计划总览', icon: 'calendar', data: {} }],
    inbox: [{ id: 'inbox-main', kind: 'main', title: '归集清单', icon: 'inbox', data: {} }]
  },
  activeWorkTab: { today: 'today-main', inbox: 'inbox-main' },
  workCollapsed: { today: false, inbox: false }, // 任务栏收起状态（按页面隔离）
  workAllOpen: false,                            // 收起后的“全部任务”下拉
  workSeq: 0,
  historyPlans: HISTORY_PLANS.map(p => Object.assign({}, p)), // 历史计划记录（可删除）
  historyOpen: null,                             // 当前展开的历史记录
  exportOpen: false,                             // 导出格式菜单
  flowFold: { timeline: false, steps: {} },      // 流程图折叠状态（轨迹图 + 每条记录闭环图）
  sidebarOpen: false
};

const CITY_COORDS = {
  '杭州': { lat: 30.2741, lon: 120.1551 },
  '成都': { lat: 30.5728, lon: 104.0668 }
};

/* ---------- 全新用户 / 自建旅程 ---------- */
// 真正的「没用过这个软件」：既没有自建行程，也没有载入演示行程
function isBlank() { return !state.customTrip && !state.demoOn; }

// 行程列表：自建旅程在前，演示行程按需追加
function tripsList() {
  const list = [];
  if (state.customTrip) {
    const t = state.customTrip;
    list.push({ id: 'custom', name: t.meta.tripName, dates: t.meta.dateRange, status: '我的旅程', members: t.meta.members.length });
  }
  if (state.demoOn) list.push(...ALL_TRIPS);
  return list;
}

// 统一的空态提示卡
function emptyGate(title, desc, actionsHtml) {
  return `<div class="card card-pad empty-gate">
    <span class="empty-ic">${ico('route', 'lg')}</span>
    <b>${esc(title)}</b>
    <p>${esc(desc)}</p>
    <div class="empty-actions">${actionsHtml}</div>
  </div>`;
}

// 空旅程时，整页只保留标题与引导
function blankViewPage(title, desc, gateTitle, gateDesc, actions) {
  return `
  <div class="page-head"><div><h1>${esc(title)}</h1><p>${esc(desc)}</p></div></div>
  ${emptyGate(gateTitle, gateDesc, actions)}`;
}

function customs() { return state.customsByTrip[state.tripId] || []; }

/* 灵感归集：预置灵感 + 用户新增，统一成一个按行程隔离、可自由增删编辑的清单 */
function allInspirations() {
  if (!state.inspByTrip[state.tripId]) {
    state.inspByTrip[state.tripId] = DATA.inspirations.map(x => Object.assign({}, x));
  }
  return state.inspByTrip[state.tripId];
}
function edited() {
  if (!state.editedByTrip[state.tripId]) state.editedByTrip[state.tripId] = {};
  return state.editedByTrip[state.tripId];
}

/* ---------- 浏览器式多任务标签（仅今日计划 / 灵感归集） ---------- */
function tabsOf(page) { return state.workTabs[page]; }
function activeTab(page) {
  const list = tabsOf(page);
  return list.find(t => t.id === state.activeWorkTab[page]) || list[0];
}
function newWorkTab(page, kind, title, icon, data = {}) {
  state.workSeq += 1;
  const tab = { id: `${page}-${kind}-${state.workSeq}`, kind, title, icon, data, dirty: false };
  tabsOf(page).push(tab);
  state.activeWorkTab[page] = tab.id;
  state.workCollapsed[page] = false; // 新建任务时自动展开，确保能看到新标签
  state.workMenuOpen = false;
  state.workAllOpen = false;
  render();
  return tab;
}
function closeWorkTab(page, id) {
  if (id === `${page}-main`) { toast('总览标签不能关闭'); return; }
  const list = tabsOf(page);
  const i = list.findIndex(t => t.id === id);
  if (i < 0) return;
  list.splice(i, 1);
  if (state.activeWorkTab[page] === id) {
    state.activeWorkTab[page] = list[Math.max(0, i - 1)].id;
  }
  render();
}
function switchWorkTab(page, id) {
  captureActiveTab();
  state.activeWorkTab[page] = id;
  state.workMenuOpen = false;
  state.workAllOpen = false;
  render();
}
function captureActiveTab() {
  const page = state.view;
  if (page !== 'today' && page !== 'inbox') return;
  const tab = activeTab(page);
  if (!tab || tab.kind === 'main') return;
  const val = sel => ($(sel) ? $(sel).value : undefined);
  if (page === 'today' && tab.kind === 'item') {
    const f = tab.data.fields || (tab.data.fields = {});
    ['time', 'tag', 'title', 'place', 'meta', 'desc'].forEach(k => {
      const v = val('#item' + k.charAt(0).toUpperCase() + k.slice(1));
      if (v !== undefined) f[k] = v;
    });
  } else if (page === 'inbox' && tab.kind === 'insp') {
    const f = tab.data.fields || (tab.data.fields = {});
    ['type', 'status', 'text', 'from', 'time'].forEach(k => {
      const v = val('#inspForm' + k.charAt(0).toUpperCase() + k.slice(1));
      if (v !== undefined) f[k] = v;
    });
  }
}
function workMenuHtml(page) {
  if (!state.workMenuOpen) return '';
  const opts = page === 'today'
    ? [['work-new-item', 'edit', '新增安排任务', '打开独立表单，可同时编辑多项'], ['work-new-day', 'calendar', '行程日历视图', '跳转系统日历与地图落位']]
    : [['work-new-insp', 'inbox', '新增灵感任务', '独立表单，草稿不会互相覆盖'], ['work-new-shot', 'image', '截图识别任务', '授权选图后 AI 提取要点']];
  return `<div class="work-menu">${opts.map(([a, ic, t, d]) => `<button class="work-menu-item" data-action="${a}">${ico(ic, 'sm')}<span><b>${esc(t)}</b><small>${esc(d)}</small></span></button>`).join('')}</div>`;
}
function workAllHtml(page) {
  if (!state.workAllOpen) return '';
  const list = tabsOf(page);
  const active = activeTab(page);
  return `<div class="work-all-menu">
    <div class="work-all-title">全部任务 · ${list.length}</div>
    ${list.map(t => `<button class="work-all-item ${t === active ? 'on' : ''}" data-action="switch-work-tab" data-page="${page}" data-id="${esc(t.id)}">
      ${ico(t.icon || 'file', 'sm')}<span>${esc(t.title)}</span>${t.dirty ? '<i class="dot"></i>' : ''}
    </button>`).join('')}
  </div>`;
}
function workTabBarHtml(page) {
  const list = tabsOf(page);
  const active = activeTab(page);
  const collapsed = !!state.workCollapsed[page];
  const tabHtml = t => `<div class="work-tab ${t === active ? 'on' : ''}" data-action="switch-work-tab" data-page="${page}" data-id="${esc(t.id)}">
      ${ico(t.icon || 'file', 'sm')}<span>${esc(t.title)}</span>${t.dirty ? '<i class="dot"></i>' : ''}
      ${t.id !== `${page}-main` ? `<button class="work-tab-x" data-action="close-work-tab" data-page="${page}" data-id="${esc(t.id)}" title="关闭任务">${ico('x', 'sm')}</button>` : ''}
    </div>`;
  return `<div class="work-tabbar ${collapsed ? 'collapsed' : ''}">
    ${collapsed
      ? `<div class="work-all-wrap ${state.workAllOpen ? 'open' : ''}">
          <button class="work-all-toggle" data-action="toggle-work-all" data-page="${page}" aria-expanded="${state.workAllOpen}" title="点击查看全部任务并切换">
            ${ico(active.icon || 'file', 'sm')}
            <span class="work-all-now"><small>当前任务 · 点击切换</small><b>${esc(active.title)}</b>${active.dirty ? '<i class="dot"></i>' : ''}</span>
            <span class="work-all-num">${list.length} 个</span>
            ${ico('chevron', 'sm')}
          </button>
          ${workAllHtml(page)}
        </div>`
      : `<div class="work-tabs">${list.map(tabHtml).join('')}</div>`}
    <div class="work-bar-tools">
      <div class="work-plus-wrap">
        <button class="work-plus" data-action="toggle-work-menu" data-page="${page}" title="新建任务">${ico('plus', 'sm')}</button>
        ${workMenuHtml(page)}
      </div>
      <button class="work-del" data-action="work-del-tab" data-page="${page}" title="一键删除当前任务" aria-label="一键删除当前任务">${ico('trash', 'sm')}</button>
      <span class="work-count">${list.length} 个任务并行</span>
      <button class="work-collapse" data-action="toggle-work-collapse" data-page="${page}" title="${collapsed ? '展开任务栏，查看全部任务' : '收起任务栏，腾出编辑空间'}">${ico('chevron', 'sm')}<span>${collapsed ? '展开' : '收起'}</span></button>
    </div>
  </div>`;
}

/* ---------- 本地自动保存（localStorage，仅存本机，不上传） ---------- */
const PERSIST_KEY = 'tongxing-prototype-v1';
function persistSnapshot() {
  const tabs = JSON.parse(JSON.stringify(state.workTabs));
  ['today', 'inbox'].forEach(p => (tabs[p] || []).forEach(t => {
    if (t.data && Array.isArray(t.data.previews)) t.data.previews = []; // 图片 blob URL 刷新后失效，不存
  }));
  return {
    v: 2, // 快照版本：v1 及更早（含演示行程）不再兼容，按全新用户启动
    demoOn: state.demoOn,
    tripId: state.tripId,
    customTrip: state.customTrip ? JSON.parse(JSON.stringify(state.customTrip)) : null,
    days: (state.customTrip || !state.demoOn) ? {} : {
      hz: DATA_HZ.days.map(d => ({ id: d.id, items: d.items })),
      cd: DATA_CD.days.map(d => ({ id: d.id, items: d.items }))
    },
    inspByTrip: state.inspByTrip,
    editedByTrip: state.editedByTrip,
    customsByTrip: state.customsByTrip,
    workTabs: tabs,
    activeWorkTab: state.activeWorkTab,
    workCollapsed: state.workCollapsed,
    workSeq: state.workSeq,
    historyPlans: state.historyPlans,
    confirmed: state.confirmed,
    feedback: state.feedback,
    loopStep: state.loopStep,
    selectedAlt: state.selectedAlt,
    flowFold: state.flowFold,
    shareType: state.shareType,
    inspDraft: state.inspDraft,
    savedAt: new Date().toISOString()
  };
}
function saveState() {
  try { localStorage.setItem(PERSIST_KEY, JSON.stringify(persistSnapshot())); } catch (e) { /* 隐私模式或配额限制时静默降级 */ }
}
function loadState() {
  let raw = null;
  try { raw = localStorage.getItem(PERSIST_KEY); } catch (e) { return false; }
  if (!raw) return false;
  let s = null;
  try { s = JSON.parse(raw); } catch (e) { return false; }
  if (!s || typeof s !== 'object') return false;
  // 旧版本快照（没有版本号或版本低于 2）里带着演示行程与预制素材，
  // 与「全新用户」定位冲突，直接忽略，按空状态启动。
  if (s.v !== 2) return false;
  if (typeof s.demoOn === 'boolean') state.demoOn = s.demoOn;
  if (typeof s.tripId === 'string') state.tripId = s.tripId;
  if (s.customTrip && typeof s.customTrip === 'object' && s.customTrip.meta && Array.isArray(s.customTrip.days)) {
    state.customTrip = s.customTrip;
  }
  if (s.days && typeof s.days === 'object' && !state.customTrip) {
    ['hz', 'cd'].forEach(id => {
      const saved = s.days[id];
      if (!Array.isArray(saved)) return;
      const target = id === 'hz' ? DATA_HZ : DATA_CD;
      saved.forEach(sd => {
        const d = target.days.find(x => x.id === sd.id);
        if (d && Array.isArray(sd.items)) d.items = sd.items;
      });
    });
  }
  ['inspByTrip', 'editedByTrip', 'customsByTrip', 'workTabs', 'activeWorkTab', 'workCollapsed', 'historyPlans', 'flowFold', 'selectedAlt'].forEach(k => {
    if (s[k] && typeof s[k] === 'object') state[k] = s[k];
  });
  if (typeof s.workSeq === 'number') state.workSeq = s.workSeq;
  if (typeof s.confirmed === 'boolean') state.confirmed = s.confirmed;
  if (typeof s.feedback === 'string') state.feedback = s.feedback;
  if (typeof s.loopStep === 'number') state.loopStep = s.loopStep;
  if (typeof s.shareType === 'string') state.shareType = s.shareType;
  if (typeof s.inspDraft === 'string') state.inspDraft = s.inspDraft;
  return true;
}

/* ---------- 工具 ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ico = (n, cls = '') => `<svg class="ico ${cls}"><use href="#i-${n}"/></svg>`;
const tag = (t, live = false) => `<span class="source-tag ${live ? 'live' : ''}">${esc(t)}</span>`;

function toast(msg) {
  const root = $('#toastRoot');
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `${ico('check')}<span>${esc(msg)}</span>`;
  root.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateX(14px)'; setTimeout(() => el.remove(), 260); }, 2600);
}

function openModal({ title, body, confirmText = '我知道了', onConfirm }) {
  const root = $('#modalRoot');
  root.hidden = false;
  root.innerHTML = `<div class="modal" role="dialog" aria-modal="true">
    <h3>${esc(title)}</h3><p>${body}</p>
    <div class="modal-foot">
      <button class="btn" data-action="close-modal">关闭</button>
      <button class="btn primary" data-action="modal-confirm">${esc(confirmText)}</button>
    </div>
  </div>`;
  root._onConfirm = onConfirm || null;
}
function closeModal() {
  const r = $('#modalRoot');
  r.hidden = true; r.innerHTML = ''; r._onConfirm = null;
}

function openPanel(title, bodyHtml, footHtml) {
  const root = $('#modalRoot');
  root.hidden = false;
  root.innerHTML = `<div class="modal member-modal" role="dialog" aria-modal="true">
    <h3>${esc(title)}</h3>${bodyHtml}
    <div class="modal-foot">${footHtml || '<button class="btn primary" data-action="close-modal">完成</button>'}</div>
  </div>`;
}

/* ---------- 行程切换与同行人管理 ---------- */
function renderTripPop() {
  const pop = $('#tripPop');
  if (!pop) return;
  const list = tripsList();
  pop.innerHTML = `
    <div class="trip-pop-head"><b>${list.length ? '切换行程' : '我的行程'}</b><span class="tiny muted">${list.length ? `共 ${list.length} 个行程` : '还没有行程'}</span></div>
    ${list.length ? list.map(t => `<button class="trip-opt ${state.tripId === t.id ? 'on' : ''}" data-action="switch-trip" data-trip="${t.id}">
      <span class="tick">${ico('check')}</span>
      <span class="opt-main"><b>${esc(t.name)}</b><span>${esc(t.dates)} · ${t.members} 人同行</span></span>
      <span class="chip ${t.id === state.tripId ? 'green' : 'gray'}">${esc(t.status)}</span>
    </button>`).join('') : `<div class="trip-empty">${ico('route', 'sm')}<span>还没有创建任何行程，先建一段吧</span></div>`}
    <div class="trip-pop-foot">
      <button data-action="new-trip">${ico('plus', 'sm')} 新建行程</button>
      ${(state.blank || state.customTrip) ? `<button data-action="load-demo">${ico('layers', 'sm')} 载入演示数据</button>` : ''}
    </div>`;
}

function openMembers() {
  const members = DATA.meta.members;
  const rows = members.map((m, i) => `<div class="member-row">
    <span class="av av-${(i % 3) + 1}">${esc(m[0])}</span>
    <div style="flex:1"><b>${esc(m)}</b><span class="tiny muted">${i === 0 ? '发起人 · 你' : '同行人 · 已加入共享行程'}</span></div>
    <span class="chip ${i === 0 ? 'green' : 'blue'}">${i === 0 ? '本人' : '在线'}</span>
    ${i === 0 ? '' : `<button class="btn sm ghost" data-action="remove-member" data-name="${esc(m)}">移除</button>`}
  </div>`).join('');
  openPanel('同行人管理', `
    <p>共 ${members.length} 人共享当前行程：${esc(DATA.meta.tripName)}</p>
    <div class="mt12">${rows}</div>
    <div class="consent-banner mt16" style="margin-bottom:0;padding:10px 12px">${ico('shield', 'sm')}<div><b>同步边界</b><p>只有你确认后的方案变更才会同步给同行人；发消息、退订等操作仍由本人执行。</p></div></div>
  `, `<button class="btn" data-action="invite-member">${ico('plus', 'sm')}邀请同行人</button><button class="btn primary" data-action="close-modal">完成</button>`);
}

function switchTrip(id) {
  if (id === 'custom' && state.customTrip) {
    state.tripId = 'custom';
    DATA = state.customTrip;
  } else {
    const t = ALL_TRIPS.find(x => x.id === id);
    if (!t) return;
    state.demoOn = true;
    state.tripId = id;
    DATA = id === 'hz' ? DATA_HZ : DATA_CD;
  }
  state.dayIndex = 0; state.alertIndex = 0; state.confirmed = false;
  state.loopStep = 1; state.feedback = ''; state.selectedAlt = { a1: 'a1-o1', a2: 'a2-o1' };
  state.inspPreviews = []; state.inspRecognition = null; state.inspDraft = '';
  $('#tripPop').hidden = true;
  toast(`已切换到「${DATA.meta.tripName}」`);
  render();
  fetchLiveWeather();
}

/* ---------- 旅程创建 / 数据管理 ---------- */
function openTripForm() {
  const today = isoDate(new Date());
  openPanel('新建行程', `
    <p>填写基础信息就能开始，之后可随时补充灵感与每日安排。</p>
    <div class="form-grid mt12">
      <div class="full"><label>旅程名称</label><input id="tripNameInput" class="field" placeholder="例如：厦门周末" /></div>
      <div><label>目的地</label><input id="tripCityInput" class="field" placeholder="例如：厦门" /></div>
      <div><label>开始日期</label><input id="tripStartInput" type="date" class="field" value="${today}" /></div>
      <div><label>天数</label><input id="tripDaysInput" type="number" min="1" max="14" class="field" value="3" /></div>
      <div><label>同行人（逗号分隔）</label><input id="tripMembersInput" class="field" value="我" /></div>
    </div>
    <p class="tiny muted mt12">创建出的是空旅程：不含任何预制素材与安排，所有内容都由你自己添加。</p>
  `, `<button class="btn" data-action="close-modal">取消</button><button class="btn primary" data-action="save-trip">创建旅程</button>`);
}

function saveTrip() {
  const v = id => ($('#' + id) ? $('#' + id).value.trim() : '');
  const city = v('tripCityInput') || '待填写';
  const name = v('tripNameInput') || `${city === '待填写' ? '我的' : city}旅程`;
  const start = v('tripStartInput') || isoDate(new Date());
  const dayCount = parseInt(v('tripDaysInput'), 10) || 3;
  const members = v('tripMembersInput').split(/[,，、\s]+/).filter(Boolean);
  state.customTrip = makeEmptyTrip({ name, city, startDate: start, dayCount, members });
  state.tripId = 'custom';
  DATA = state.customTrip;
  state.dayIndex = 0; state.alertIndex = 0; state.confirmed = false;
  state.feedback = ''; state.loopStep = 1; state.inspDraft = '';
  state.inspPreviews = []; state.inspRecognition = null;
  closeModal();
  navigate('home');
  toast('旅程已创建，开始添加你的第一项安排');
  fetchLiveWeather();
}

function resetWorkTabs() {
  state.workTabs = {
    today: [{ id: 'today-main', kind: 'main', title: '计划总览', icon: 'calendar', data: {} }],
    inbox: [{ id: 'inbox-main', kind: 'main', title: '归集清单', icon: 'inbox', data: {} }]
  };
  state.activeWorkTab = { today: 'today-main', inbox: 'inbox-main' };
  state.workCollapsed = { today: false, inbox: false };
  state.workSeq = 0; state.workMenuOpen = false; state.workAllOpen = false;
}

function resetPlaceQuery() {
  state.manualPlace = null; state.placeInput = ''; state.placeError = ''; state.querying = false;
}

// 清空所有个人内容，回到「刚注册、什么都没用过」的状态
function wipeToNewUser() {
  try { localStorage.removeItem(PERSIST_KEY); } catch (e) { /* 隐私模式忽略 */ }
  state.customTrip = null;
  state.demoOn = false;
  state.tripId = 'new';
  DATA = DATA_EMPTY;
  state.dayIndex = 0; state.alertIndex = 0; state.confirmed = false;
  state.feedback = ''; state.loopStep = 1; state.shareType = 'chat';
  state.inspDraft = ''; state.inspPreviews = []; state.inspRecognition = null;
  state.historyPlans = []; state.historyOpen = null; state.exportOpen = false;
  state.flowFold = { timeline: false, steps: {} };
  state.inspByTrip = {}; state.editedByTrip = {}; state.customsByTrip = {};
  state.addMode = 'manual'; state.imagePreviews = []; state.recognition = null;
  resetPlaceQuery();
  resetWorkTabs();
  closeModal();
  navigate('home');
  toast('已清空，现在是全新用户');
}

// 载入预制演示数据（杭州 / 成都）
function loadDemoData() {
  try { localStorage.removeItem(PERSIST_KEY); } catch (e) { /* 隐私模式忽略 */ }
  state.customTrip = null;
  state.demoOn = true;
  state.tripId = 'hz';
  DATA = DATA_HZ;
  state.dayIndex = 0; state.alertIndex = 0; state.confirmed = false;
  state.feedback = ''; state.loopStep = 1; state.shareType = 'chat';
  state.inspDraft = ''; state.inspPreviews = []; state.inspRecognition = null;
  state.historyPlans = HISTORY_PLANS.map(p => Object.assign({}, p));
  state.historyOpen = null; state.exportOpen = false;
  state.flowFold = { timeline: false, steps: {} };
  state.inspByTrip = {}; state.editedByTrip = {}; state.customsByTrip = { hz: [], cd: [] };
  state.addMode = 'manual'; state.imagePreviews = []; state.recognition = null;
  resetPlaceQuery();
  resetWorkTabs();
  closeModal();
  navigate('home');
  toast('已载入演示数据');
  fetchLiveWeather();
}

// 兼容旧入口：清除本机保存并恢复初始演示数据
function resetSavedState() { loadDemoData(); }

function openDataManage() {
  openPanel('数据管理', `
    <p>所有数据只保存在你本机浏览器，不上传服务器。可随时载入演示数据，或彻底清空回到全新状态。</p>
    <div class="data-actions mt12">
      <button class="data-act" data-action="load-demo">
        <b>载入演示数据</b><span>载入杭州 / 成都两套预制行程、灵感与归档，适合答辩演示</span>
      </button>
      <button class="data-act danger" data-action="wipe-to-new">
        <b>清空为全新用户</b><span>删除自建行程、灵感、计划、归档与草稿，回到刚注册的状态</span>
      </button>
    </div>
    <p class="tiny muted mt12">清空不可撤销；登录账号与应用本身不受影响。</p>
    <div class="data-actions mt12">
      <button class="data-act" data-action="hard-refresh">
        <b>重新加载最新版本</b><span>清掉浏览器里的旧缓存并刷新，看到的内容与线上完全一致</span>
      </button>
    </div>
    <p class="tiny muted mt12">当前版本 ${(window.__APP_BUILD || '本地开发')} · 若页面内容与说明不符，先点上方按钮刷新一次。</p>
  `, '<button class="btn primary" data-action="close-modal">完成</button>');
}

/* 清掉 Service Worker 与缓存后重新加载，确保看到线上最新版本 */
function hardRefreshApp() {
  const done = () => location.reload();
  try {
    if (!navigator.serviceWorker || !navigator.serviceWorker.getRegistrations) { done(); return; }
    navigator.serviceWorker.getRegistrations().then(regs => {
      return Promise.all(regs.map(r => r.unregister().catch(() => false)));
    }).then(() => {
      if (!window.caches || !caches.keys) return null;
      return caches.keys().then(keys => Promise.all(keys.map(k => caches.delete(k).catch(() => false))));
    }).then(done).catch(done);
  } catch (e) { done(); }
}

/* ---------- 首页实时状态：时间 / 天气 / 定位 ---------- */
function weatherFromCode(code) {
  if (code === 0) return { label: '晴', icon: 'sun' };
  if (code <= 3) return { label: '多云', icon: 'cloud' };
  if (code <= 48) return { label: '雾', icon: 'cloud' };
  if (code <= 77) return { label: code >= 71 ? '雪' : '小雨', icon: code >= 71 ? 'cloud' : 'rain' };
  if (code <= 82) return { label: '阵雨', icon: 'rain' };
  return { label: '雷阵雨', icon: 'rain' };
}

function presetWeather() {
  const d = DATA.days[state.dayIndex] || DATA.days[0] || { date: '' };
  const w = DATA.weather[d.date] || { icon: 'cloud', label: '待同步', temp: '-- ~ --' };
  const t = parseInt(String(w.temp).split(' ~ ')[1], 10);
  const pending = w.temp === '-- ~ --';
  return {
    temp: isNaN(t) ? '--' : t, label: w.label, icon: w.icon,
    source: pending ? '待获取 · 打开定位或查询地点' : '预制演示数据（离线回退）',
    live: false
  };
}

/* ---------- 手动地点查询：地理编码 + 天气预警规则 ---------- */
const COMMON_PLACES = ['北京', '上海', '广州', '杭州', '成都', '西安', '三亚'];

// 通过 Open-Meteo 地理编码 API 把地点名解析为坐标；离线时用内置常用城市回退
async function resolvePlace(name) {
  const key = String(name || '').trim();
  if (!key) throw new Error('请输入地点名称');
  if (typeof fetch === 'function' && !CITY_COORDS[key]) {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(key)}&count=1&language=zh&format=json`;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 6000) : null;
    try {
      const r = await fetch(url, { signal: ctrl ? ctrl.signal : undefined });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      const hit = j.results && j.results[0];
      if (hit) {
        return {
          name: hit.name, admin: [hit.admin1, hit.country].filter(Boolean).join(' · '),
          lat: hit.latitude, lon: hit.longitude, source: 'Open-Meteo 地理编码 API', live: true
        };
      }
    } catch (e) { /* 落到内置回退 */ } finally { if (timer) clearTimeout(timer); }
  }
  if (CITY_COORDS[key]) {
    return { name: key, admin: '内置常用城市', lat: CITY_COORDS[key].lat, lon: CITY_COORDS[key].lon, source: '内置坐标 · 离线回退', live: false };
  }
  throw new Error('未找到该地点，请尝试城市名或检查网络');
}

// 由实时预报数据按阈值推导的提示（明确标注：规则生成，非官方气象预警）
function buildAlerts(j) {
  const out = [];
  const daily = j.daily || {};
  const cur = j.current || {};
  const codes = [cur.weather_code, ...(daily.weather_code || [])].filter(x => x !== undefined && x !== null);
  const pops = (daily.precipitation_probability_max || []).filter(x => x !== undefined && x !== null);
  const winds = (daily.wind_speed_10m_max || []).filter(x => x !== undefined && x !== null);
  const tmaxs = (daily.temperature_2m_max || []).filter(x => x !== undefined && x !== null);
  const tmins = (daily.temperature_2m_min || []).filter(x => x !== undefined && x !== null);
  const maxPop = pops.length ? Math.max(...pops) : 0;
  const maxWind = winds.length ? Math.max(...winds) : (cur.wind_speed_10m || 0);
  const maxT = tmaxs.length ? Math.max(...tmaxs) : cur.temperature_2m;
  const minT = tmins.length ? Math.min(...tmins) : cur.temperature_2m;
  if (codes.some(c => c >= 95)) out.push({ level: 'orange', title: '雷暴提醒', desc: '预报有雷暴活动，建议把户外项目调整为室内备选。' });
  if (maxPop >= 70) out.push({ level: 'orange', title: '强降雨提醒', desc: `降水概率约 ${maxPop}%，建议携带雨具并预留交通时间。` });
  else if (maxPop >= 40) out.push({ level: 'amber', title: '降雨提示', desc: `降水概率约 ${maxPop}%，部分户外活动可能受影响。` });
  if (maxWind >= 40) out.push({ level: 'amber', title: '大风提醒', desc: `最大风速约 ${Math.round(maxWind)} km/h，注意高空与临水项目。` });
  if (typeof maxT === 'number' && maxT >= 35) out.push({ level: 'orange', title: '高温提醒', desc: `最高温约 ${Math.round(maxT)}°C，注意防暑补水。` });
  if (typeof minT === 'number' && minT <= 2) out.push({ level: 'blue', title: '低温提醒', desc: `最低温约 ${Math.round(minT)}°C，注意保暖。` });
  if (!out.length) out.push({ level: 'green', title: '天气平稳', desc: '未来 24 小时未见明显降雨、大风或极端温度。' });
  return out;
}

async function queryPlace() {
  const inp = $('#placeInput');
  const name = (inp && inp.value.trim()) || state.placeInput;
  if (!name) { toast('请输入地点名称'); return; }
  state.placeInput = name;
  state.querying = true; state.placeError = '';
  const box = $('#placeResult');
  if (box) box.innerHTML = placeQueryHtml();
  try {
    const place = await resolvePlace(name);
    state.manualPlace = place;
    await fetchLiveWeather();
    toast(`已切换到「${place.name}」的天气`);
  } catch (e) {
    state.placeError = e.message || '地点查询失败';
    const b = $('#placeResult');
    if (b) b.innerHTML = placeQueryHtml();
  } finally {
    state.querying = false;
    const b = $('#placeResult');
    if (b) b.innerHTML = placeQueryHtml();
  }
}

function resetPlace() {
  state.manualPlace = null; state.placeInput = ''; state.placeError = '';
  fetchLiveWeather();
  toast('已恢复按自动定位 / 行程城市显示天气');
}

function distanceKm(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180;
  const a = Math.sin((lat2 - lat1) * r / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin((lon2 - lon1) * r / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function setTxt(id, txt) { const el = $(id); if (el) el.textContent = txt; }

/* 定位授权偏好：记住用户选择，避免每次重复询问 */
function getGeoPref() { try { return localStorage.getItem('tx-geo-auto'); } catch (e) { return null; } }
function setGeoPref(v) { try { localStorage.setItem('tx-geo-auto', v); } catch (e) { /* 隐私模式下忽略 */ } }

/* 定位授权诊断：区分「浏览器已拉黑」「嵌入式预览无权限」「非安全上下文」等情况 */
function geoEnvironment() {
  let embedded = false;
  try { embedded = window.self !== window.top; } catch (e) { embedded = true; }
  const loc = typeof location !== 'undefined' ? location : { protocol: 'http:', hostname: '127.0.0.1', href: '' };
  const isLocal = loc.hostname === 'localhost' || loc.hostname === '127.0.0.1';
  const secure = typeof window.isSecureContext === 'boolean'
    ? window.isSecureContext
    : (loc.protocol === 'https:' || loc.protocol === 'file:' || isLocal);
  return {
    embedded, secure, isLocal,
    supported: typeof navigator !== 'undefined' && !!navigator.geolocation,
    href: loc.href
  };
}

async function geoPermissionState() {
  try {
    if (typeof navigator !== 'undefined' && navigator.permissions && navigator.permissions.query) {
      const r = await navigator.permissions.query({ name: 'geolocation' });
      return r.state || 'unknown';
    }
  } catch (e) { /* 部分浏览器不支持查询，按未知处理 */ }
  return 'unknown';
}

async function showGeoHelp() {
  const env = geoEnvironment();
  const perm = await geoPermissionState();
  let cause = '';
  const steps = [];
  if (!env.supported) {
    cause = '当前环境没有提供定位接口，通常是嵌入式预览或未开启浏览器定位功能。';
    steps.push('在系统浏览器（Chrome / Edge）中打开本页，而不是应用内的预览窗口。');
    steps.push('检查系统设置里的「位置服务」是否已开启。');
  } else if (!env.secure) {
    cause = '浏览器只允许 HTTPS 或本机地址使用定位，当前页面不是安全上下文。';
    steps.push('用 http://127.0.0.1:8765/index.html 打开，或部署到 HTTPS 地址。');
  } else if (env.embedded) {
    cause = '当前页面嵌在应用预览框架里，浏览器默认禁止框架内的页面申请定位权限。';
    steps.push('点击「在新窗口打开」，在系统浏览器中单独打开本页再授权。');
    steps.push('或直接用浏览器打开 index.html / http://127.0.0.1:8765/index.html。');
    steps.push('如果预览窗口地址栏出现「位置」图标，也可以在那里手动改为允许。');
  } else if (perm === 'denied') {
    cause = '这个站点之前被设置了「禁止定位」，浏览器不会再弹授权框。';
    steps.push('点击地址栏左侧的锁形图标 → 网站设置 → 位置，改为「允许」。');
    steps.push('Chrome 也可在 设置 → 隐私和安全 → 网站设置 → 位置 中删除本站点记录。');
    steps.push('改完后点「重新授权」；若仍失败，重启浏览器再试。');
  } else {
    cause = '浏览器拒绝了本次定位请求，可能是点了「阻止」或系统位置服务未开启。';
    steps.push('检查系统位置服务是否开启，然后点「重新授权」。');
    steps.push('若再次弹出授权框，请选择「允许」。');
    steps.push('仍不行时，点地址栏的锁形图标把位置权限改为允许。');
  }
  const body = `<div class="geo-help">
    <div class="geo-help-cause">${ico('info', 'sm')}<span>${esc(cause)}</span></div>
    <b class="small">按顺序尝试</b>
    <ol>${steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
    <p class="tiny muted">当前地址：${esc(env.href || 'http://127.0.0.1:8765/index.html')}</p>
    <p class="tiny muted">不想折腾定位也可以：首页的「查询地点天气」支持手动输入城市/景点，照样能看实时天气和天气预警。</p>
  </div>`;
  const foot = `<div class="row wrap" style="gap:8px">
    <button class="btn sm" data-action="close-modal">关闭</button>
    <button class="btn sm" data-action="goto-place">改用地点查询</button>
    <button class="btn sm" data-action="open-new-window">在新窗口打开</button>
    <button class="btn sm primary" data-action="retry-location">重新授权</button>
  </div>`;
  openPanel('定位授权失败 · 原因与解决', body, foot);
}

function updateLiveBar() {
  if (!$('#liveClock')) return;
  const n = state.live.now;
  setTxt('#liveClock', n.toLocaleTimeString('zh-CN', { hour12: false }));
  setTxt('#liveDate', `${n.getFullYear()}/${String(n.getMonth() + 1).padStart(2, '0')}/${String(n.getDate()).padStart(2, '0')} 周${'日一二三四五六'[n.getDay()]}`);
  const w = state.live.weather || presetWeather();
  const rawCity = state.manualPlace ? state.manualPlace.name : (state.live.city || DATA.meta.city);
  const shownCity = rawCity === '待填写' ? '未设置地点' : rawCity;
  setTxt('#liveWeather', w.temp === '--' ? w.label : `${w.temp}° ${w.label}`);
  setTxt('#liveWeatherSub', `${shownCity} · ${w.source}`);
  const src = $('#liveSource');
  if (src) src.innerHTML = `<span class="chip ${w.live ? 'blue' : 'gray'}">${w.live ? '实时 API' : '离线数据'}</span>`;
  const loc = state.live.location;
  setTxt('#liveLocationLabel', state.live.locating ? '实时定位 · 自动同步中' : (loc ? '实时定位 · 已自动同步' : '实时定位 · 待授权'));
  setTxt('#liveLocation', loc ? loc.label : (state.live.locating ? '定位中…' : '未开启定位'));
  if (loc) {
    const c = CITY_COORDS[DATA.meta.city];
    const d = c ? distanceKm(loc.lat, loc.lon, c.lat, c.lon) : null;
    setTxt('#liveLocationSub', d !== null
      ? `距${DATA.meta.city}约 ${Math.round(d)} km · 精度 ${Math.round(loc.accuracy)} m`
      : `精度 ${Math.round(loc.accuracy)} m`);
  } else {
    const err = state.live.geoError || '';
    setTxt('#liveLocationSub', err.includes('被拒绝')
      ? '点右侧「?」查看原因与解决办法，或改用地点查询'
      : (err || '首次会请求浏览器授权，之后自动同步'));
  }
  const btn = $('#locBtn');
  if (btn) btn.textContent = state.live.locating ? '停止自动定位' : (loc ? '恢复自动定位' : '开启自动定位');
}

async function fetchLiveWeather() {
  // 优先级：用户手动输入地点 > 当前定位 > 行程城市
  const mp = state.manualPlace;
  const loc = state.live.location;
  const c = mp ? { lat: mp.lat, lon: mp.lon } : (loc ? { lat: loc.lat, lon: loc.lon } : CITY_COORDS[DATA.meta.city]);
  const cityName = mp ? mp.name : (state.live.city || DATA.meta.city);
  if (!c || typeof fetch !== 'function') {
    state.live.weather = presetWeather(); state.live.alerts = []; state.live.extra = null; updateLiveBar(); return;
  }
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lon}&current=temperature_2m,weather_code,relative_humidity_2m,apparent_temperature,wind_speed_10m&daily=weather_code,precipitation_probability_max,wind_speed_10m_max,temperature_2m_max,temperature_2m_min&forecast_days=3&timezone=auto`;
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 6000) : null;
  try {
    const r = await fetch(url, { signal: ctrl ? ctrl.signal : undefined });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    const w = weatherFromCode(j.current.weather_code);
    const cur = j.current || {};
    state.live.weather = {
      temp: Math.round(cur.temperature_2m),
      label: w.label, icon: w.icon,
      source: `Open-Meteo 实时天气 · ${mp ? '手动查询' : (loc ? '当前城市' : cityName)} · 每 5 分钟自动刷新`, live: true,
      city: cityName, updatedAt: new Date()
    };
    state.live.extra = {
      humidity: cur.relative_humidity_2m, feels: cur.apparent_temperature, wind: cur.wind_speed_10m,
      maxT: j.daily ? j.daily.temperature_2m_max : null, minT: j.daily ? j.daily.temperature_2m_min : null
    };
    state.live.alerts = buildAlerts(j);
  } catch (e) {
    state.live.weather = presetWeather(); state.live.alerts = []; state.live.extra = null;
  } finally {
    if (timer) clearTimeout(timer);
    updateLiveBar();
    const b = $('#placeResult');
    if (b && state.view === 'home') b.innerHTML = placeQueryHtml();
  }
}

async function reverseGeocode(lat, lon) {
  if (typeof fetch !== 'function') throw new Error('fetch unavailable');
  const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=zh`;
  const r = await fetch(url);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  const city = (j.city || j.locality || j.principalSubdivision || '').replace(/[市地区]$/, '');
  const label = [j.principalSubdivision, j.city, j.locality].filter(Boolean).join(' · ') || `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
  return { city, label };
}

function stopLocating() {
  if (state.live.watchId !== null && navigator.geolocation) navigator.geolocation.clearWatch(state.live.watchId);
  state.live.watchId = null;
  state.live.locating = false;
  setGeoPref('off');
  updateLiveBar();
  toast('自动定位已停止，下次进入不再请求');
}

function toggleLocation(silent = false) {
  if (state.live.locating) { stopLocating(); return; }
  if (!navigator.geolocation) { state.live.geoError = '当前环境不支持定位'; updateLiveBar(); return; }
  state.live.geoError = '';
  state.live.locating = true;
  setGeoPref('on');
  updateLiveBar();
  if (!silent) toast('正在请求定位授权');
  state.live.watchId = navigator.geolocation.watchPosition(async (pos) => {
    const { latitude, longitude, accuracy } = pos.coords;
    const prev = state.live.location;
    state.live.location = {
      lat: latitude, lon: longitude, accuracy: accuracy || 0,
      label: prev ? prev.label : `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`
    };
    updateLiveBar();
    if (!prev || Math.abs(prev.lat - latitude) > 0.01 || Math.abs(prev.lon - longitude) > 0.01) {
      fetchLiveWeather();
      reverseGeocode(latitude, longitude).then(({ city, label }) => {
        if (state.live.location) {
          state.live.location.label = label;
          if (city) state.live.city = city;
          updateLiveBar();
          fetchLiveWeather(); // 城市名解析后刷新标注，确保按当前城市显示
        }
      }).catch(() => {});
    }
  }, (err) => {
    state.live.locating = false;
    state.live.geoError = err.code === 1 ? '定位权限被拒绝，可在浏览器设置中开启' : '定位失败，请检查设备设置';
    if (err.code === 1) setGeoPref('off');
    updateLiveBar();
    if (!silent) showGeoHelp();
  }, { enableHighAccuracy: false, maximumAge: 60000, timeout: 12000 });
}

function startClock() {
  state.live.now = new Date();
  if (window.__liveClockTimer) return;
  window.__liveClockTimer = setInterval(() => { state.live.now = new Date(); updateLiveBar(); }, 1000);
}

/* ---------- 今日计划：新增 / 编辑 / 删除安排 ---------- */
const ITEM_TAGS = [
  ['交通', 'blue'], ['住宿', 'gray'], ['餐饮', 'green'], ['灵感', 'violet'],
  ['人文', 'blue'], ['慢逛', 'violet'], ['夜间', 'amber'], ['自由活动', 'gray'],
  ['受影响', 'orange'], ['其他', 'gray']
];

/* ---------- 图片识别（主动授权 + 预制解析演示） ---------- */
const AI_PRESETS = [
  { time: '12:30', tag: '餐饮', tagClass: 'green', title: '午餐 · 楼外楼', place: '孤山路 30 号', desc: '识别到餐厅图片：杭帮菜馆，适合正餐', meta: ['人均 ¥120', '需取号'] },
  { time: '15:00', tag: '灵感', tagClass: 'violet', title: '西湖断桥步行', place: '西湖景区', desc: '识别到景区照片：断桥与白堤，适合慢走', meta: ['约 2.5 km', '免费'] },
  { time: '09:40', tag: '交通', tagClass: 'blue', title: '高铁 G7373 到站', place: '杭州东站', desc: '识别到车票图片：上海虹桥 → 杭州东，3 人同行', meta: ['票务', '3 人'] }
];

/* 灵感归集：截图要点预制解析（演示，非真实视觉模型） */
const INSP_PRESETS = [
  { text: '小红书攻略截图：「灵隐寺要早去，7:30 前到飞来峰基本不排队」', from: '我 · 授权截图' },
  { text: '「西湖边想吃一顿正经杭帮菜，别去景区门口那种游客店」', from: '我 · 授权截图' },
  { text: '高铁票截图：12/05 上海虹桥 → 杭州东 09:40，3 人', from: '我 · 授权截图' }
];

function addFormFields(pre) {
  const v = (k, d = '') => esc(pre && pre[k] !== undefined && pre[k] !== '' ? pre[k] : d);
  const options = ITEM_TAGS.map(([name]) => `<option value="${name}" ${pre && pre.tag === name ? 'selected' : ''}>${name}</option>`).join('');
  return `<div class="form-grid mt12">
    <div><label>时间</label><input id="itemTime" class="field" type="time" value="${v('time', suggestedTime())}"></div>
    <div><label>类型</label><select id="itemTag" class="field">${options}</select></div>
    <div class="full"><label>安排名称</label><input id="itemTitle" class="field" value="${v('title', '新安排')}" placeholder="例如：午餐 · 楼外楼"></div>
    <div><label>地点</label><input id="itemPlace" class="field" value="${v('place')}" placeholder="例如：孤山路 30 号"></div>
    <div><label>补充信息（逗号分隔）</label><input id="itemMeta" class="field" value="${v('meta')}" placeholder="人均 ¥120，需取号"></div>
    <div class="full"><label>说明</label><textarea id="itemDesc" class="field" placeholder="这项安排的理由或备注">${v('desc')}</textarea></div>
  </div>`;
}

function openAddItemModal() {
  const manual = state.addMode === 'manual';
  const previews = state.imagePreviews;
  const rec = state.recognition;
  const body = `
    <p>选择录入方式，添加后自动按时间排入当天行程。</p>
    <div class="mode-tabs">
      <button class="mode-tab ${manual ? 'on' : ''}" data-action="add-mode" data-mode="manual">${ico('edit', 'sm')}手动填写</button>
      <button class="mode-tab ${manual ? '' : 'on'}" data-action="add-mode" data-mode="image">${ico('image', 'sm')}图片识别</button>
    </div>
    ${manual ? `<p class="mt12">已为你填好建议时间、类型与名称，按需修改即可。</p>${addFormFields({ tag: '自由活动' })}` : `
      <div class="photo-auth">${ico('shield')}<div><b>需要你主动授权</b><p>只有你点选并确认的图片才会被读取识别，不静默扫描整本相册。</p></div></div>
      <input id="imageInput" type="file" accept="image/*" multiple hidden />
      <button class="btn mt12" data-action="pick-images">${ico('image', 'sm')}${previews.length ? '继续选择照片' : '授权并选取照片'}</button>
      ${previews.length ? `<div class="photo-strip mt12">${previews.map((p, i) => `<div class="photo-thumb"><img src="${esc(p.url)}" alt="${esc(p.name)}"/><button data-action="remove-image" data-index="${i}" title="移除">${ico('x', 'sm')}</button></div>`).join('')}</div>
        <div class="tiny muted mt8">已选 ${previews.length} 张 · ${esc(previews.map(p => p.name).join('、'))}</div>` : ''}
      ${previews.length && !rec ? `<button class="btn primary mt12" data-action="recognize-images">${ico('spark', 'sm')}AI 识别并生成安排</button>` : ''}
      ${rec ? `<div class="recognition-result"><div class="row wrap"><span class="chip green">${ico('spark', 'sm')}AI 识别结果 · 可编辑</span>${tag('预制解析 · 演示', true)}</div>
        <p class="tiny muted">识别要素已填入下方表单，确认无误后保存为安排。</p>${addFormFields({ ...rec, meta: (rec.meta || []).join('，') })}</div>` : ''}
    `}`;
  const foot = manual
    ? `<button class="btn" data-action="close-modal">取消</button><button class="btn primary" data-action="save-item" data-index="-1">添加安排</button>`
    : rec
      ? `<button class="btn" data-action="re-recognize">重新识别</button><button class="btn primary" data-action="save-item" data-index="-1">保存为安排</button>`
      : `<button class="btn" data-action="close-modal">取消</button>`;
  openPanel('添加安排', body, foot);
}

function newItemTask(index = -1) {
  captureActiveTab();
  const day = DATA.days[state.dayIndex];
  const item = index >= 0 ? day.items[index] : null;
  if (index >= 0 && !item) return;
  const fields = item ? {
    time: item.time, tag: item.tag, title: item.title, place: item.place,
    meta: (item.meta || []).join('，'), desc: item.desc
  } : { time: '', tag: '自由活动', title: '', place: '', meta: '', desc: '' };
  return newWorkTab('today', 'item', item ? `编辑：${item.title}` : `新安排 ${state.workSeq + 1}`, item ? 'edit' : 'plus',
    { index, dayIndex: state.dayIndex, mode: 'manual', fields, previews: [], recognition: null });
}

function saveItemTask(id) {
  const tab = tabsOf('today').find(t => t.id === id);
  if (!tab) return;
  state.activeWorkTab.today = id;
  captureActiveTab();
  const f = tab.data.fields || {};
  const title = String(f.title || '').trim();
  const time = String(f.time || '').trim();
  const tagName = String(f.tag || '').trim();
  if (!title) { toast('请填写安排名称'); return; }
  if (!time) { toast('请选择时间'); return; }
  if (!tagName) { toast('请选择类型'); return; }
  const tagClass = (ITEM_TAGS.find(t => t[0] === tagName) || ['其他', 'gray'])[1];
  const meta = String(f.meta || '').split(/[，,、]/).map(s => s.trim()).filter(Boolean);
  const day = DATA.days[tab.data.dayIndex] || DATA.days[0];
  const prev = tab.data.index >= 0 ? day.items[tab.data.index] : null;
  const item = {
    time, title, place: String(f.place || '').trim() || '待定', tag: tagName, tagClass,
    desc: String(f.desc || '').trim() || '用户手动添加的安排', meta,
    affected: tagName === '受影响' ? true : (prev ? !!prev.affected : false)
  };
  if (tab.data.index >= 0) day.items[tab.data.index] = item; else day.items.push(item);
  day.items.sort((a, b) => a.time.localeCompare(b.time));
  closeWorkTab('today', id);
  toast(tab.data.index >= 0 ? '安排已更新' : '安排已添加');
}

function newInspTask(id = null) {
  captureActiveTab();
  const it = id ? inspById(id) : null;
  if (id && !it) return;
  const fields = it ? {
    type: it.type, status: it.status, text: it.text, from: it.from, time: it.time
  } : { type: state.shareType, status: '待解析', text: '', from: '我 · 手动输入', time: '刚刚' };
  return newWorkTab('inbox', 'insp', it ? `编辑：${it.typeName}` : `新灵感 ${state.workSeq + 1}`, it ? 'edit' : 'inbox',
    { id: id || null, mode: 'manual', fields, previews: [], recognition: null });
}

function saveInspTask(id) {
  const tab = tabsOf('inbox').find(t => t.id === id);
  if (!tab) return;
  state.activeWorkTab.inbox = id;
  captureActiveTab();
  const f = tab.data.fields || {};
  const text = String(f.text || '').trim();
  if (!text) { toast('请填写灵感内容'); return; }
  const type = String(f.type || 'chat');
  const typeName = (INSP_TYPES.find(t => t[0] === type) || INSP_TYPES[0])[1];
  const list = allInspirations();
  const item = {
    id: tab.data.id || 'custom-' + Date.now(), type, typeName, text,
    from: String(f.from || '').trim() || '我 · 手动输入',
    time: String(f.time || '').trim() || '刚刚',
    status: String(f.status || '待解析'),
    source: '用户主动分享', custom: true
  };
  if (tab.data.id) {
    const i = list.findIndex(x => x.id === tab.data.id);
    if (i < 0) return;
    list[i] = item;
  } else list.unshift(item);
  closeWorkTab('inbox', id);
  toast(tab.data.id ? '灵感已更新' : '灵感已归集');
}

function suggestedTime() {
  const items = DATA.days[state.dayIndex].items;
  if (!items.length) return '09:00';
  const [h, m] = items.map(i => i.time).sort().pop().split(':').map(Number);
  let total = Math.min(h * 60 + m + 90, 23 * 60 + 30);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function openItemForm(index = -1) {
  const day = DATA.days[state.dayIndex];
  const item = index >= 0 ? day.items[index] : null;
  const v = (k, d = '') => esc(item && item[k] !== undefined ? item[k] : d);
  const options = ITEM_TAGS.map(([name]) => `<option value="${name}" ${item ? (item.tag === name ? 'selected' : '') : (name === '自由活动' ? 'selected' : '')}>${name}</option>`).join('');
  const body = `<p>${item ? '修改后按时间自动重新排序。' : '已为你填好建议时间、类型与名称，按需修改即可。'}</p>
    <div class="form-grid mt12">
      <div><label>时间</label><input id="itemTime" class="field" type="time" value="${v('time', suggestedTime())}"></div>
      <div><label>类型</label><select id="itemTag" class="field">${options}</select></div>
      <div class="full"><label>安排名称</label><input id="itemTitle" class="field" value="${v('title', '新安排')}" placeholder="例如：午餐 · 楼外楼"></div>
      <div><label>地点</label><input id="itemPlace" class="field" value="${v('place')}" placeholder="例如：孤山路 30 号"></div>
      <div><label>补充信息（逗号分隔）</label><input id="itemMeta" class="field" value="${esc(item ? (item.meta || []).join('，') : '')}" placeholder="人均 ¥120，需取号"></div>
      <div class="full"><label>说明</label><textarea id="itemDesc" class="field" placeholder="这项安排的理由或备注">${v('desc')}</textarea></div>
    </div>`;
  const foot = `${item ? `<button class="btn" data-action="del-item" data-index="${index}">删除</button>` : ''}
    <button class="btn" data-action="close-modal">取消</button>
    <button class="btn primary" data-action="save-item" data-index="${index}">${item ? '保存修改' : '添加安排'}</button>`;
  openPanel(item ? '编辑安排' : '添加安排', body, foot);
}

function saveItemForm(index = -1) {
  const val = id => ($(id) ? $(id).value.trim() : '');
  const title = val('#itemTitle');
  const time = val('#itemTime');
  const tagName = val('#itemTag');
  if (!title) { toast('请填写安排名称'); return; }
  if (!time) { toast('请选择时间'); return; }
  if (!tagName) { toast('请选择类型'); return; }
  const tagClass = (ITEM_TAGS.find(t => t[0] === tagName) || ['其他', 'gray'])[1];
  const meta = val('#itemMeta').split(/[，,、]/).map(s => s.trim()).filter(Boolean);
  const day = DATA.days[state.dayIndex];
  const prev = index >= 0 ? day.items[index] : null;
  const item = {
    time,
    title,
    place: val('#itemPlace') || '待定',
    tag: tagName,
    tagClass,
    desc: val('#itemDesc') || '用户手动添加的安排',
    meta,
    affected: tagName === '受影响' ? true : (prev ? !!prev.affected : false)
  };
  if (index >= 0) day.items[index] = item; else day.items.push(item);
  day.items.sort((a, b) => a.time.localeCompare(b.time));
  if (index < 0) { state.imagePreviews = []; state.recognition = null; state.addMode = 'manual'; }
  closeModal(); render();
  toast(index >= 0 ? '安排已更新' : '安排已添加');
}

/* ---------- 路线示意图（纯 SVG · 标注模拟数据） ---------- */
function mapSvg(className = 'mapbox') {
  return `<div class="${className}"><svg viewBox="0 0 300 200" preserveAspectRatio="xMidYMid slice" aria-label="路线示意图">
    <rect width="300" height="200" fill="#E8F0EA"/>
    <path d="M0 120 Q70 90 130 130 T300 100 L300 200 L0 200Z" fill="#D5E9DF"/>
    <path d="M0 150 Q80 125 150 160 T300 140" fill="none" stroke="#BEDDCD" stroke-width="2"/>
    <path d="M-10 150 C 60 130, 90 80, 160 70 S 260 90, 320 40" stroke="#fff" stroke-width="9" fill="none" opacity=".9"/>
    <path d="M40 -10 C 60 60, 120 100, 110 220" stroke="#fff" stroke-width="7" fill="none" opacity=".8"/>
    <path d="M200 -10 C 190 70, 250 120, 230 220" stroke="#fff" stroke-width="7" fill="none" opacity=".8"/>
    <path d="M-10 60 C 80 40, 140 20, 320 110" stroke="#fff" stroke-width="5" fill="none" opacity=".65"/>
    <g font-family="sans-serif" font-size="9" fill="#7B9488"><text x="16" y="30">西湖</text><text x="228" y="164">城区</text><text x="120" y="188">之江</text></g>
    <path d="M70 128 C 100 100, 150 96, 190 66 S 250 52, 268 34" stroke="#0E7C66" stroke-width="3.5" fill="none" stroke-dasharray="7 5" stroke-linecap="round"/>
    <g font-family="sans-serif" font-weight="bold" text-anchor="middle" fill="#fff" font-size="10">
      <circle cx="70" cy="128" r="11" fill="#0E7C66" stroke="#fff" stroke-width="3"/><text x="70" y="132">1</text>
      <circle cx="150" cy="96" r="11" fill="#0E7C66" stroke="#fff" stroke-width="3"/><text x="150" y="100">2</text>
      <circle cx="220" cy="58" r="11" fill="#E8704F" stroke="#fff" stroke-width="3"/><text x="220" y="62">3</text>
      <circle cx="268" cy="34" r="11" fill="#0E7C66" stroke="#fff" stroke-width="3"/><text x="268" y="38">4</text>
    </g>
    <rect x="8" y="8" width="76" height="18" rx="9" fill="rgba(255,255,255,.85)"/>
    <text x="46" y="20" text-anchor="middle" font-size="9" fill="#617A6F" font-family="sans-serif">${esc(DATA.meta.city)} · 路线示意</text>
  </svg><span class="map-note">地图路线：标注模拟数据（演示）</span></div>`;
}

/* ---------- 闭环条 ---------- */
function loopStrip(large = false) {
  return `<div class="loop-strip">${DATA.loopSteps.map((s, i) => {
    const cls = i < state.loopStep ? 'done' : (i === state.loopStep ? 'current' : '');
    return `${i ? `<span class="loop-arrow">${ico('arrow', 'sm')}</span>` : ''}
      <div class="loop-step ${cls}"><b>${i + 1}</b><div><strong>${esc(s.name)}</strong>${large ? `<div class="tiny muted">${esc(s.desc)}</div>` : ''}</div></div>`;
  }).join('')}</div>`;
}

/* ---------- 手动地点天气查询面板 ---------- */
function placeQueryHtml() {
  const mp = state.manualPlace;
  const w = state.live.weather;
  const live = w && w.live;
  const extra = state.live.extra;
  const alerts = state.live.alerts || [];
  const placeHead = mp
    ? `<div class="place-current">${ico('pin', 'sm')}<div><b>${esc(mp.name)}</b><small>${esc(mp.admin)} · ${esc(mp.source)}</small></div><span class="spacer"></span>${tag('手动查询', true)}<button class="btn sm" data-action="reset-place">恢复自动</button></div>`
    : '';
  const weatherCard = live ? `
    <div class="place-weather">
      <div class="place-wx-main">${ico(w.icon || 'cloud')}<div><b>${w.temp}° ${esc(w.label)}</b><small>${esc(mp ? mp.name : (state.live.city || DATA.meta.city))} · Open-Meteo 实时数据</small></div></div>
      <div class="place-wx-stats">
        <div><span>体感</span><b>${extra && extra.feels !== undefined ? Math.round(extra.feels) + '°' : '--'}</b></div>
        <div><span>湿度</span><b>${extra && extra.humidity !== undefined ? Math.round(extra.humidity) + '%' : '--'}</b></div>
        <div><span>风速</span><b>${extra && extra.wind !== undefined ? Math.round(extra.wind) + ' km/h' : '--'}</b></div>
      </div>
    </div>` : '';
  const alertList = live ? `
    <div class="place-alerts">
      <div class="row wrap mb8"><b class="small">天气预警</b>${tag('实时预报 · 规则生成', true)}<span class="tiny muted">非官方气象台预警，按公开预报阈值推导</span></div>
      ${alerts.map(a => `<div class="place-alert ${a.level}"><span class="alert-icon">${ico(a.level === 'green' ? 'check' : (a.title.includes('雨') || a.title.includes('雷') ? 'rain' : 'sun'))}</span><div><b>${esc(a.title)}</b><p>${esc(a.desc)}</p></div></div>`).join('')}
    </div>` : `<div class="place-empty">${ico('info', 'sm')}<span>输入地点后自动展现实时天气与预警；当前为离线回退数据。</span></div>`;
  return `${placeHead}${weatherCard}${state.placeError ? `<div class="place-error">${ico('info', 'sm')}${esc(state.placeError)}</div>` : ''}${alertList}`;
}

/* ============================================================
   视图 1 · 首页总览
   ============================================================ */
/* 首页实时状态条（时间 / 天气 / 定位），欢迎页与总览页共用 */
function liveBarHtml() {
  return `<div class="live-bar">
    <div class="live-cell">
      <span class="live-ic">${ico('clock')}</span>
      <div class="live-main"><label>当前时间 · 实时</label><b id="liveClock">--:--:--</b><small id="liveDate">--</small></div>
    </div>
    <div class="live-cell">
      <span class="live-ic">${ico('cloud')}</span>
      <div class="live-main"><label>实时天气</label><b id="liveWeather">--</b><small id="liveWeatherSub">同步中…</small></div>
      <span id="liveSource">${tag('离线数据')}</span>
    </div>
    <div class="live-cell">
      <span class="live-ic">${ico('pin')}</span>
      <div class="live-main"><label id="liveLocationLabel">实时定位 · 待授权</label><b id="liveLocation">未开启定位</b><small id="liveLocationSub">首次会请求浏览器授权，之后自动同步</small></div>
      <button class="btn sm ghost geo-help-btn" data-action="geo-help" title="查看定位授权说明">?</button>
      <button class="btn sm" id="locBtn" data-action="toggle-location">开启自动定位</button>
    </div>
  </div>`;
}

/* 全新用户的首页：没有任何行程时的引导页 */
function renderWelcomeHome() {
  const steps = [
    ['inbox', '① 主动分享', '把聊天里的一句话、一张攻略截图、一段票务信息分享进来，只有你点选的内容才会被读取。'],
    ['spark', '② AI 理解', '自动抽取时间、地点、人数与偏好，每一项都带来源与置信度，可以逐项修正。'],
    ['route', '③ 生成行程', '结合天气、地图与日历落位成可执行安排；有变化时给替代方案，最后仍由你确认。']
  ];
  return `
  <div class="page-head">
    <div><h1>首页总览</h1><p>这是一个全新的账号：还没有行程、灵感与归档记录</p></div>
    <div class="head-actions">
      <button class="btn" data-action="load-demo">${ico('layers', 'sm')}看看演示数据</button>
      <button class="btn primary" data-action="new-trip">${ico('plus', 'sm')}创建旅程</button>
    </div>
  </div>

  <section class="welcome-hero">
    <div class="welcome-copy">
      <span class="hero-kicker">GET STARTED · 从这里开始</span>
      <h1>把散落的灵感<br/>变成一段能走的行程</h1>
      <p>你主动分享聊天、截图、收藏与票务，AI 抽取时间、地点、人数和偏好，生成可执行行程；天气或闭馆有变化时给出替代方案，最后一步始终由你确认。</p>
      <div class="welcome-actions">
        <button class="btn primary" data-action="new-trip">${ico('plus', 'sm')}创建第一段旅程</button>
        <button class="btn" data-view="inbox">${ico('inbox', 'sm')}先分享一条灵感</button>
      </div>
      <div class="welcome-note">${ico('shield', 'sm')}不静默读取相册与聊天记录 · 所有内容仅保存在本机</div>
    </div>
    <div class="welcome-steps">
      ${steps.map(([ic, t, d]) => `<div class="welcome-step">
        <span class="welcome-step-ic">${ico(ic)}</span>
        <div><b>${esc(t)}</b><p>${esc(d)}</p></div>
      </div>`).join('')}
    </div>
  </section>

  ${liveBarHtml()}

  <div class="grid g2 mt16">
    ${emptyGate('还没有行程', '创建一段旅程后，今日计划、AI 理解与行程生成都会围绕它展开。', `<button class="btn primary" data-action="new-trip">${ico('plus', 'sm')}创建旅程</button>`)}
    ${emptyGate('还没有归集任何灵感', '灵感归集是起点：把聊天、截图、收藏与票务主动分享进来，AI 才能开始理解。', `<button class="btn" data-view="inbox">${ico('inbox', 'sm')}去灵感归集</button>`)}
  </div>

  <div class="card card-pad mt16">
    <div class="card-head"><h3 class="card-title">${ico('info')}全新账号说明</h3>${tag('本地保存 · 不上传')}</div>
    <div class="boundary" style="margin-top:0">
      <div class="mock"><b>${ico('info', 'sm')}这里没有预制内容</b><p>为了让你完整体验新用户视角，默认不加载任何演示行程与素材。</p></div>
      <div class="real"><b>${ico('layers', 'sm')}想看完整效果</b><p>点右上角「看看演示数据」，可载入杭州 / 成都两套预制行程，随时也能清空回来。</p></div>
    </div>
  </div>`;
}

function renderHome() {
  if (isBlank()) return renderWelcomeHome();
  const d = DATA.days[0];
  const inspCount = allInspirations().length;
  const w0 = DATA.weather[d.date] || { icon: 'cloud', label: '待同步', temp: '-- ~ --', tip: '添加地点后自动同步天气', source: '待获取' };
  const hiParts = String(w0.temp).split(' ~ ');
  const hi = (hiParts[1] || hiParts[0] || '--').replace('°C', '');
  const memberCount = DATA.meta.members.length;
  const alertCount = DATA.alerts.length;
  return `
  <div class="page-head">
    <div><h1>首页总览</h1><p>${DATA.meta.dateRange} · ${memberCount} 人同行 · ${DATA.days.length} 天行程</p></div>
    <div class="head-actions">
      <button class="btn" data-view="inbox">${ico('plus', 'sm')}添加灵感</button>
      <button class="btn primary" data-view="today">${ico('arrow', 'sm')}查看今日计划</button>
    </div>
  </div>

  <section class="hero">
    <div class="hero-top">
      <div>
        <div class="hero-kicker">NEXT TRIP · 下一站</div>
        <h1>${DATA.meta.tripName}</h1>
        <div class="hero-meta">${DATA.meta.dateRange} · 共 ${DATA.days.length} 天可执行行程</div>
      </div>
      <div class="hero-weather">${ico(w0.icon)}<div><b>${hi === '--' ? w0.label : `${w0.label} · ${hi}°C`}</b><span class="tiny">${DATA.meta.city === '待填写' ? '未设置地点' : DATA.meta.city} · 出发日</span></div></div>
    </div>
    <div class="hero-bottom">
      <div class="hero-stat"><b>${d.items.length} 项</b><span>首日行程安排</span></div>
      <div class="hero-stat"><b>${inspCount} 条</b><span>已归集灵感</span></div>
      <div class="hero-stat"><b>${alertCount} 项</b><span>待确认变更</span></div>
      <div class="spacer"></div>
      <div class="hero-people">
        <div class="avatar-stack">${DATA.meta.members.map((m, i) => `<span class="av av-${(i % 3) + 1}">${m[0]}</span>`).join('')}</div>
        <span class="count-chip">${ico('users', 'sm')} ${memberCount} 人共享</span>
      </div>
    </div>
  </section>

  ${liveBarHtml()}

  <div class="card card-pad mt16" id="placeQueryCard">
    <div class="card-head"><h3 class="card-title">${ico('pin')}查询地点天气</h3><span class="card-sub">输入地点，自动展现实时天气与天气预警</span></div>
    <div class="input-row"><input id="placeInput" value="${esc(state.placeInput)}" placeholder="输入城市 / 景点名，例如：北京、三亚、灵隐寺" /><button class="btn primary" data-action="query-place" ${state.querying ? 'disabled' : ''}>${ico('search', 'sm')}${state.querying ? '查询中…' : '查询天气'}</button></div>
    <div class="place-quick">${COMMON_PLACES.map(p => `<button class="chip" data-action="quick-place" data-name="${esc(p)}">${esc(p)}</button>`).join('')}</div>
    <div class="tiny muted mt8">地点由公开地理编码 API 解析（离线时用内置城市回退）；预警为实时预报按阈值推导，非官方气象台预警。</div>
    <div id="placeResult" class="place-result">${placeQueryHtml()}</div>
  </div>

  <div class="section-label"><b>功能入口</b><span>点击任意模块直接使用</span></div>
  <div class="quick-grid">
    ${[
      ['today', 'calendar', 'green', '今日计划', '查看与增删每日安排', `${d.items.length} 项`],
      ['inbox', 'inbox', 'violet', '灵感归集', '主动分享聊天 / 截图 / 票务', `${inspCount} 条`],
      ['understand', 'spark', 'blue', 'AI 理解', '抽取要素并逐项修正', `${DATA.extracted.length} 项`],
      ['plan', 'route', 'green', '行程生成', '生成可执行行程方案', `${DATA.days.length} 天`],
      ['alerts', 'bell', 'orange', '变化提醒', '天气 / 闭馆影响分析', `${alertCount} 项`],
      ['confirm', 'check', 'blue', '用户确认', '同步同行人与反馈', !DATA.alerts.length ? '无需确认' : (state.confirmed ? '已完成' : '待确认')]
    ].map(([view, ic, color, title, desc, badge]) => `
      <button class="quick-card" data-view="${view}">
        <span class="quick-ic ${color}">${ico(ic)}</span>
        <span class="quick-body"><b>${esc(title)}</b><small>${esc(desc)}</small></span>
        <span class="quick-badge">${esc(badge)}</span>
        ${ico('arrow', 'sm')}
      </button>`).join('')}
  </div>

  <div class="grid g2 mt16">
    <div class="card card-pad">
      <div class="card-head"><h3 class="card-title">${ico('clock')}接下来</h3><button class="btn sm ghost" data-view="today">完整行程 ${ico('arrow', 'sm')}</button></div>
      <div class="row wrap"><span class="chip green">${d.label} · ${d.date.slice(5).replace('-', '/')} ${d.weekday}</span><span class="chip">${d.weatherText}</span>${w0.temp === '-- ~ --' ? tag('待同步') : tag('模拟天气')}</div>
      <div class="mt8">${d.items.length ? d.items.slice(0, 3).map(it => `<div class="mini-item"><span class="mini-time">${it.time}</span><div><b>${esc(it.title)}</b><span>${esc(it.place)} · ${esc(it.tag)}</span></div></div>`).join('') : `<div class="inline-empty" style="margin:4px 0 0"><div><b>还没有安排</b><p>去「今日计划」添加第一项，或用图片识别从截图生成。</p></div></div>`}</div>
    </div>
    <div class="card card-pad">
      <div class="card-head"><h3 class="card-title">${ico('bell')}待处理</h3><button class="btn sm ghost" data-view="alerts">查看全部 ${ico('arrow', 'sm')}</button></div>
      ${DATA.alerts.length ? DATA.alerts.map(a => `<div class="mini-item"><span class="mini-time tiny" style="width:auto;color:var(--muted)">${esc(a.title.split(' ')[0])}</span><div><b>${esc(a.title.split(' ').slice(1).join(' '))}</b><span>${esc(a.impactText)}</span></div></div>`).join('') : `<div class="inline-empty" style="margin:4px 0 0"><div><b>暂无待处理变更</b><p>天气、闭馆等变化会自动在这里提示。</p></div></div>`}
      <div class="consent-banner mt16" style="margin-bottom:0;padding:10px 12px">${ico('shield', 'sm')}<div><b>隐私边界</b><p>仅展示你主动分享的内容；图片需主动授权选取，不静默扫描相册。</p></div></div>
    </div>
  </div>

  <div class="card card-pad mt16">
    <div class="card-head"><h3 class="card-title">${ico('refresh')}完整闭环</h3><span class="card-sub">理解需求 → 提供方案 → 用户行动 → 反馈调整</span></div>
    ${loopStrip()}
    <div class="row mt16" style="gap:8px">
      ${ico('info', 'sm')}<span class="small muted">当前处于「${esc(DATA.loopSteps[Math.min(state.loopStep, 3)].name)}」阶段</span>
      <button class="btn sm" data-view="alerts">变化提醒</button>
      <button class="btn sm primary" data-view="confirm">用户确认并提交反馈</button>
    </div>
  </div>`;
}

/* ============================================================
   视图 2 · 今日计划
   ============================================================ */
function todayMainHtml() {
  const day = DATA.days[state.dayIndex] || DATA.days[0];
  const w = DATA.weather[day.date] || { icon: 'cloud', label: '待同步', temp: '--', tip: '添加地点后自动同步天气', source: '待获取' };
  const rain = w.icon === 'rain';
  const pending = w.temp === '-- ~ --';
  return `
  <div class="page-head">
    <div><h1>今日计划</h1><p>${isBlank() ? `${day.date} · ${day.weekday} · 还没有任何安排，添加第一项就能开始` : `演示视角：${day.date} · ${day.weekday} · 所有行程由灵感与约束落位生成`}</p></div>
    <div class="head-actions"><button class="btn" data-view="plan">${ico('wand', 'sm')}重新生成行程</button><button class="btn primary" data-action="add-item">${ico('plus', 'sm')}添加安排</button></div>
  </div>

  <div class="day-tabs mb8">${DATA.days.map((d, i) => `<button class="day-tab ${i === state.dayIndex ? 'on' : ''}" data-action="set-day" data-day="${i}"><b>${d.label} · ${d.weekday}</b><span>${d.date.slice(5).replace('-', '/')} · ${d.weatherText}</span></button>`).join('')}</div>

  <div class="weather-bar ${rain ? 'rain' : ''} mt16">
    <div class="wicon">${ico(w.icon)}</div>
    <div><b>${day.label} · ${w.label}${pending ? '' : ' ' + w.temp}</b><p>${w.tip}</p></div>
    <div class="spacer"></div>
    ${tag(w.source, w.icon !== 'cloud')}
    <span class="chip ${pending ? 'gray' : (rain ? 'orange' : 'blue')}">${pending ? '待同步' : (rain ? '注意户外项目' : '适合出行')}</span>
  </div>

  <div class="grid g2 mt16" style="grid-template-columns:minmax(0,1.35fr) minmax(0,1fr)">
    <div class="card card-pad">
      <div class="card-head"><h3 class="card-title">${ico('clock')}${day.label} · 时间轴</h3><span class="card-sub">${day.items.length} 项安排 · 可编辑 / 增删</span></div>
      <div class="timeline">${day.items.map((it, i) => `
        <div class="tl-item">
          <div class="tl-time">${esc(it.time)}</div>
          <div class="tl-rail"><div class="tl-dot ${it.affected ? 'alt' : ''}"></div><div class="tl-line"></div></div>
          <div class="tl-card ${it.affected ? 'affected' : ''}">
            <div class="tl-card-actions">
              <button class="tl-act" data-action="edit-item" data-index="${i}" title="编辑安排">${ico('edit', 'sm')}</button>
              <button class="tl-act danger" data-action="del-item" data-index="${i}" title="删除安排">${ico('x', 'sm')}</button>
            </div>
            <h4>${esc(it.title)}<span class="chip ${it.tagClass}">${esc(it.tag)}</span>${it.affected ? '<span class="chip orange">待调整</span>' : ''}</h4>
            <p>${esc(it.desc)}</p>
            <div class="tl-meta"><span>${ico('pin', 'sm')}${esc(it.place)}</span>${(it.meta || []).map(m => `<span>${ico('check', 'sm')}${esc(m)}</span>`).join('')}</div>
          </div>
        </div>`).join('')}</div>
      ${day.items.length ? '' : `<div class="inline-empty">${ico('calendar', 'sm')}<div><b>这一天还没有安排</b><p>点下方「添加一项安排」，或用「图片识别」从截图里自动生成。</p></div></div>`}
      <button class="add-item-row" data-action="add-item">${ico('plus', 'sm')}添加一项安排</button>
      ${day.items.some(i => i.affected) ? `<div class="alert-card mt16"><div class="alert-head"><div class="alert-icon">${ico('bell')}</div><div><b>本日有 ${day.items.filter(i => i.affected).length} 项安排受影响</b><p>已生成替代方案，等待你确认</p></div><div class="spacer"></div><button class="btn sm accent" data-view="alerts">查看方案</button></div></div>` : ''}
    </div>
    <div>
      <div class="card card-pad">${mapSvg('mapbox')}</div>
      <div class="card card-pad mt16">
        <div class="card-head"><h3 class="card-title">${ico('calendar')}系统日历</h3>${tag('系统权限 · 示意')}</div>
        ${DATA.calendarEvents.map(e => `<div class="mini-item"><span class="mini-time">${e.time}</span><div><b>${esc(e.title)}</b><span>${esc(e.source)}</span></div></div>`).join('')}
        <div class="tiny muted mt12">${DATA.calendarEvents.length ? '日历事件通过系统授权读取，原型中为标注来源的演示数据。' : '还没有日历事件；授权系统日历后可自动同步到这里。'}</div>
      </div>
      <div class="card card-pad mt16">
        <div class="card-head"><h3 class="card-title">${ico('users')}同行人状态</h3></div>
        ${DATA.syncMembers.map(m => `<div class="sync-item"><span class="av ${m.cls}">${m.initial}</span><b>${m.name}</b><span class="spacer"></span><span class="sync-state">${esc(m.state)}</span></div>`).join('')}
      </div>
    </div>
  </div>`;
}

/* 今日计划：按任务标签渲染（每个任务独立草稿） */
function renderToday() {
  const tab = activeTab('today');
  return `
  <div class="page-head">
    <div><h1>今日计划 · 多任务</h1><p>像浏览器标签一样并行处理：任务栏可收起腾出空间，所有任务自动换行放下，切换时草稿独立保留</p></div>
    <div class="head-actions"><button class="btn" data-view="plan">${ico('wand', 'sm')}重新生成行程</button><button class="btn primary" data-action="work-new-item">${ico('plus', 'sm')}新建安排任务</button></div>
  </div>
  ${workTabBarHtml('today')}
  <div class="work-panel">${tab.kind === 'main' ? todayMainHtml() : itemTaskHtml(tab)}</div>`;
}

function itemTaskHtml(tab) {
  const d = tab.data || {};
  const fields = d.fields || {};
  const isEdit = d.index >= 0;
  const manual = d.mode !== 'image';
  const previews = d.previews || [];
  const rec = d.recognition;
  const day = DATA.days[d.dayIndex] || DATA.days[0];
  return `<section class="card card-pad work-task">
    <div class="work-task-head">
      <div><h3 class="card-title">${ico(isEdit ? 'edit' : 'plus')}${esc(tab.title)}</h3><p class="tiny muted">${esc(day.label)} · ${isEdit ? '修改后按时间自动重新排序' : '可与其他任务并行编辑，切换标签不丢失草稿'}</p></div>
      ${tag('独立任务')}
    </div>
    ${!isEdit ? `<div class="mode-tabs">
      <button class="mode-tab ${manual ? 'on' : ''}" data-action="tab-add-mode" data-mode="manual">${ico('edit', 'sm')}手动填写</button>
      <button class="mode-tab ${manual ? '' : 'on'}" data-action="tab-add-mode" data-mode="image">${ico('image', 'sm')}图片识别</button>
    </div>` : ''}
    ${manual ? `<p class="mt12">已为你填好建议时间、类型与名称，按需修改即可。</p>${addFormFields(fields)}` : `
      <div class="photo-auth">${ico('shield')}<div><b>需要你主动授权</b><p>只有你点选并确认的图片才会被读取识别，不静默扫描整本相册。</p></div></div>
      <input id="tabImageInput" type="file" accept="image/*" multiple hidden />
      <button class="btn mt12" data-action="tab-pick-images">${ico('image', 'sm')}${previews.length ? '继续选择照片' : '授权并选取照片'}</button>
      ${previews.length ? `<div class="photo-strip mt12">${previews.map((p, i) => `<div class="photo-thumb"><img src="${esc(p.url)}" alt="${esc(p.name)}"/><button data-action="tab-remove-image" data-index="${i}" title="移除">${ico('x', 'sm')}</button></div>`).join('')}</div>
        <div class="tiny muted mt8">已选 ${previews.length} 张 · ${esc(previews.map(p => p.name).join('、'))}</div>` : ''}
      ${previews.length && !rec ? `<button class="btn primary mt12" data-action="tab-recognize">${ico('spark', 'sm')}AI 识别并生成安排</button>` : ''}
      ${rec ? `<div class="recognition-result"><div class="row wrap"><span class="chip green">${ico('spark', 'sm')}AI 识别结果 · 可编辑</span>${tag('预制解析 · 演示', true)}</div>
        <p class="tiny muted">识别要素已填入下方表单，确认无误后保存。</p>${addFormFields(fields)}</div>` : ''}
    `}
    <div class="work-task-foot">
      ${isEdit ? `<button class="btn danger" data-action="tab-del-item">删除安排</button>` : ''}
      <button class="btn" data-action="tab-close">关闭任务</button>
      <button class="btn primary" data-action="tab-save-item">${isEdit ? '保存修改' : '添加安排'}</button>
    </div>
  </section>`;
}

/* ---------- 灵感归集：新增 / 编辑 / 删除 ---------- */
const INSP_TYPES = [
  ['chat', '聊天分享'], ['image', '截图分享'], ['bookmark', '收藏分享'], ['ticket', '票务分享']
];
const INSP_STATUS = ['待解析', '已解析'];

function inspById(id) { return allInspirations().find(x => x.id === id); }

function openInspForm(id = null) {
  const it = id ? inspById(id) : null;
  const v = (k, d = '') => esc(it && it[k] !== undefined ? it[k] : d);
  const typeOpts = INSP_TYPES.map(([k, name]) => `<option value="${k}" ${it ? (it.type === k ? 'selected' : '') : (k === state.shareType ? 'selected' : '')}>${name}</option>`).join('');
  const statusOpts = INSP_STATUS.map(s => `<option ${it ? (it.status === s ? 'selected' : '') : ''}>${s}</option>`).join('');
  const body = `<p>${it ? '修改后立即更新归集清单，可随时删除。' : '新增一条你主动分享的灵感，可按需修改或删除。'}</p>
    <div class="form-grid mt12">
      <div><label>来源类型</label><select id="inspFormType" class="field">${typeOpts}</select></div>
      <div><label>解析状态</label><select id="inspFormStatus" class="field">${statusOpts}</select></div>
      <div class="full"><label>内容</label><textarea id="inspFormText" class="field" placeholder="粘贴一句话、截图要点或票务信息">${v('text')}</textarea></div>
      <div><label>来源</label><input id="inspFormFrom" class="field" value="${v('from', '我 · 手动输入')}" placeholder="例如：小林 · 微信群"></div>
      <div><label>时间</label><input id="inspFormTime" class="field" value="${v('time', '刚刚')}" placeholder="例如：刚刚"></div>
    </div>`;
  const foot = `${it ? `<button class="btn" data-action="del-insp" data-id="${esc(it.id)}">删除</button>` : ''}
    <button class="btn" data-action="close-modal">取消</button>
    <button class="btn primary" data-action="save-insp" data-id="${it ? esc(it.id) : ''}">${it ? '保存修改' : '添加灵感'}</button>`;
  openPanel(it ? '编辑灵感' : '添加灵感', body, foot);
}

function saveInspForm(id = null) {
  const val = sel => ($(sel) ? $(sel).value.trim() : '');
  const text = val('#inspFormText');
  if (!text) { toast('请填写灵感内容'); return; }
  const type = val('#inspFormType') || 'chat';
  const typeName = (INSP_TYPES.find(t => t[0] === type) || INSP_TYPES[0])[1];
  const list = allInspirations();
  const item = {
    id: id || 'custom-' + Date.now(),
    type, typeName, text,
    from: val('#inspFormFrom') || '我 · 手动输入',
    time: val('#inspFormTime') || '刚刚',
    status: val('#inspFormStatus') || '待解析',
    source: '用户主动分享', custom: true
  };
  if (id) {
    const i = list.findIndex(x => x.id === id);
    if (i < 0) return;
    list[i] = item;
  } else {
    list.unshift(item);
  }
  closeModal(); render();
  toast(id ? '灵感已更新' : '灵感已归集');
}

/* ============================================================
   视图 3 · 灵感归集（第一层）
   ============================================================ */
function inboxMainHtml() {
  const shareTypes = [
    ['chat', '聊天分享', 'chat'], ['image', '截图分享', 'image'],
    ['bookmark', '收藏分享', 'bookmark'], ['ticket', '票务分享', 'ticket']
  ];
  const all = allInspirations();
  return `
  <div class="page-head">
    <div><h1>灵感归集</h1><p>第一层 · 数据接入与授权 —— 每一条都由你主动分享进入</p></div>
    <div class="head-actions">${tag('第一层 · 数据接入')}<button class="btn" data-action="add-insp-form">${ico('plus', 'sm')}添加灵感</button><button class="btn primary" data-view="understand">${ico('spark', 'sm')}交给 AI 理解</button></div>
  </div>

  <div class="consent-banner">
    ${ico('shield')}
    <div><b>隐私边界写在前面：不静默扫描相册，不抓取聊天记录</b>
    <p>只有你逐条点选分享的聊天、截图、收藏、票务才会进入作品；截图识别必须你主动授权并逐张选择，不扫描整本相册。所有条目可随时编辑或删除，图片授权与识别结果可撤销。</p></div>
  </div>

  <div class="card card-pad">
    <div class="card-head"><h3 class="card-title">${ico('plus')}主动分享一条灵感</h3><span class="card-sub">输入内容后加入归集列表；截图分享需先授权相册</span></div>
    <div class="share-row">${shareTypes.map(([k, label, ic]) => `<button class="share-type ${state.shareType === k ? 'on' : ''}" data-action="share-type" data-type="${k}">${ico(ic, 'sm')}${label}</button>`).join('')}</div>
    ${state.shareType === 'image' ? `
      <div class="photo-auth">${ico('shield')}<div><b>截图分享需要你主动授权相册</b><p>只有你点选并确认的截图才会被读取识别，不静默扫描整本相册；授权后可随时撤销。</p></div></div>
      <input id="inspImageInput" type="file" accept="image/*" multiple hidden />
      <button class="btn mt12" data-action="pick-insp-images">${ico('image', 'sm')}${state.inspPreviews.length ? '继续选择截图' : '授权并选取截图'}</button>
      ${state.inspPreviews.length ? `<div class="photo-strip mt12">${state.inspPreviews.map((p, i) => `<div class="photo-thumb"><img src="${esc(p.url)}" alt="${esc(p.name)}"/><button data-action="remove-insp-image" data-index="${i}" title="移除">${ico('x', 'sm')}</button></div>`).join('')}</div>
        <div class="tiny muted mt8">已选 ${state.inspPreviews.length} 张 · ${esc(state.inspPreviews.map(p => p.name).join('、'))}</div>` : ''}
      ${state.inspPreviews.length && !state.inspRecognition ? `<button class="btn primary mt12" data-action="recognize-insp-images">${ico('spark', 'sm')}AI 识别并提取要点</button>` : ''}
      ${state.inspRecognition ? `<div class="recognition-result"><div class="row wrap"><span class="chip green">${ico('spark', 'sm')}AI 识别要点 · 可编辑</span>${tag('预制解析 · 演示', true)}</div>
        <p class="tiny muted">要点已填入下方输入框，确认或修正后再分享。</p></div>` : ''}
    ` : ''}
    <div class="input-row mt12"><input id="shareInput" value="${esc(state.inspRecognition ? state.inspRecognition.text : state.inspDraft)}" placeholder="粘贴一句话、截图要点或票务信息，例如：想去西湖边吃杭帮菜…" /><button class="btn primary" data-action="add-insp">${ico('plus', 'sm')}分享</button></div>
  </div>

  <div class="card card-pad mt16">
    <div class="card-head"><h3 class="card-title">${ico('inbox')}已归集素材</h3><span class="card-sub">共 ${all.length} 条 · 可自由编辑 / 增删</span></div>
    <div class="insp-grid">${all.length ? all.map(it => `
      <div class="insp-card">
        <div class="tl-card-actions">
          <button class="tl-act" data-action="edit-insp" data-id="${esc(it.id)}" title="编辑灵感">${ico('edit', 'sm')}</button>
          <button class="tl-act danger" data-action="del-insp" data-id="${esc(it.id)}" title="删除灵感">${ico('x', 'sm')}</button>
        </div>
        <div class="insp-head"><div class="insp-icon ${it.type}">${ico(it.type)}</div><b class="small">${esc(it.typeName)}</b><span class="spacer"></span><span class="chip green">${esc(it.status)}</span></div>
        <p>${esc(it.text)}</p>
        <div class="insp-foot"><span class="tiny">${esc(it.from)} · ${esc(it.time)}</span><span class="row" style="gap:6px">${tag(it.source)}</span></div>
      </div>`).join('') : `<div class="inline-empty">${ico('inbox', 'sm')}<div><b>还没有归集任何素材</b><p>在上方输入一句话，或点「截图分享」授权选取一张攻略截图，这里就会出现你的第一条灵感。</p></div></div>`}</div>
  </div>

  <div class="grid g2 mt16">
    <div class="card card-pad">
      <div class="card-head"><h3 class="card-title">${ico('cloud')}天气数据</h3>${tag('公开 API · 标注模拟', true)}</div>
      <div class="api-row">${ico('cloud')}<div><b class="small">${esc(DATA.meta.city === '待填写' ? '未设置地点' : DATA.meta.city)} · 未来 ${DATA.days.length} 日天气</b><span class="tiny muted">通过公开天气 API 获取；原型中标注为模拟数据</span></div><span class="spacer"></span><span class="chip blue">只读</span></div>
      ${Object.entries(DATA.weather).map(([d, w]) => `<div class="mini-item"><span class="mini-time">${d.slice(5)}</span><div><b>${w.temp === '-- ~ --' ? w.label : `${w.label} ${w.temp}`}</b><span>${w.tip}</span></div></div>`).join('')}
    </div>
    <div class="card card-pad">
      <div class="card-head"><h3 class="card-title">${ico('calendar')}日历数据</h3>${tag('系统权限 · 示意')}</div>
      <div class="api-row">${ico('lock')}<div><b class="small">系统日历授权</b><span class="tiny muted">需用户明确授权后读取；不访问其他私有数据</span></div><span class="spacer"></span><span class="chip blue">授权</span></div>
      ${DATA.calendarEvents.map(e => `<div class="mini-item"><span class="mini-time">${e.time}</span><div><b>${esc(e.title)}</b><span>${esc(e.source)}</span></div></div>`).join('')}
      <div class="boundary mt16"><div class="mock"><b>${ico('shield', 'sm')}明确不做的事</b><p>不静默扫描相册、不抓取聊天记录、不静默获取定位与通讯录。</p></div><div class="real"><b>${ico('check', 'sm')}用户掌控</b><p>每条来源可见、可删、可修正；图片授权与识别结果随时可撤销。</p></div></div>
    </div>
  </div>`;
}

function renderInbox() {
  const tab = activeTab('inbox');
  return `
  <div class="page-head">
    <div><h1>灵感归集 · 多任务</h1><p>第一层 · 数据接入与授权 —— 每条都由你主动分享；任务栏可收起，多条灵感并行编辑且草稿独立</p></div>
    <div class="head-actions">${tag('第一层 · 数据接入')}<button class="btn" data-action="work-new-insp">${ico('plus', 'sm')}新建灵感任务</button><button class="btn primary" data-view="understand">${ico('spark', 'sm')}交给 AI 理解</button></div>
  </div>
  ${workTabBarHtml('inbox')}
  <div class="work-panel">${tab.kind === 'main' ? inboxMainHtml() : inspTaskHtml(tab)}</div>`;
}

/* 历史记录导出：本地生成文件，不上传、不请求后端 */
function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function exportHistory(format = 'json', id = null) {
  const list = id ? state.historyPlans.filter(p => p.id === id) : state.historyPlans;
  if (!list.length) { toast('暂无可导出的记录'); return; }
  const stamp = new Date().toISOString().slice(0, 10);
  if (format === 'csv') {
    const head = ['名称', '日期', '城市', '天数', '人数', '状态', '摘要', '亮点', '主动分享数', '变化提醒数', '反馈沉淀'];
    const rows = list.map(p => [p.name, p.dates, p.city, p.days, p.members.join('、'), p.status, p.summary, p.highlights.join('、'), p.inspirations, p.changes, p.feedback]);
    const csv = [head, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    downloadFile(`历史计划记录_${stamp}.csv`, '\ufeff' + csv, 'text/csv;charset=utf-8');
  } else {
    downloadFile(`历史计划记录_${stamp}.json`, JSON.stringify(list, null, 2), 'application/json;charset=utf-8');
  }
  state.exportOpen = false;
  render();
  toast(`已导出 ${list.length} 条记录 · ${format.toUpperCase()}`);
}
function exportMenuHtml() {
  if (!state.exportOpen) return '';
  return `<div class="export-menu">
    <button class="export-item" data-action="export-history" data-format="json">${ico('code', 'sm')}<span><b>导出全部 · JSON</b><small>完整字段，便于备份与再次导入</small></span></button>
    <button class="export-item" data-action="export-history" data-format="csv">${ico('layers', 'sm')}<span><b>导出全部 · CSV</b><small>表格格式，可用 Excel 打开</small></span></button>
  </div>`;
}
/* 单条记录的闭环流程图：把归档数据映射成「理解需求 → 提供方案 → 用户行动 → 反馈调整」 */
function historyFlowHtml(p) {
  const steps = [
    ['chat', '主动分享', `${p.inspirations} 条`, '聊天 / 截图 / 收藏'],
    ['spark', 'AI 理解', '已结构化', '要素可核查可修正'],
    ['wand', '方案生成', `${p.days} 天行程`, p.highlights[0] || '按偏好生成'],
    ['bell', '变化提醒', `${p.changes} 次`, p.changes ? '已处理并调整' : '无变化'],
    ['check', '用户确认', '已确认', '敏感操作本人执行'],
    ['route', '反馈沉淀', '已归档', '下次规划复用']
  ];
  return `<div class="history-flow" data-action="toggle-step-flow" data-id="${esc(p.id)}" title="点击空白处折叠流程图">${steps.map(([ic, label, value, desc], i) => `<div class="flow-step">
    <span class="flow-node">${ico(ic, 'sm')}</span><b>${esc(label)}</b><span class="flow-val">${esc(value)}</span><small>${esc(desc)}</small>
    ${i < steps.length - 1 ? '<i class="flow-arrow">' + ico('arrow', 'sm') + '</i>' : ''}
  </div>`).join('')}</div>`;
}
/* 历史轨迹流程图：按时间串联归档与当前行程 */
function historyTimelineHtml() {
  const sorted = state.historyPlans.slice().sort((a, b) => a.dates.localeCompare(b.dates));
  const all = sorted.concat([{ name: '当前行程', dates: DATA.meta.dateRange, current: true }]);
  const folded = !!state.flowFold.timeline;
  return `<div class="card card-pad history-timeline ${folded ? 'folded' : ''}">
    <div class="card-head">
      <button class="flow-fold-toggle ${folded ? '' : 'open'}" data-action="toggle-timeline-flow" aria-expanded="${!folded}">${ico('route')}历史轨迹流程图${ico('chevron', 'sm')}</button>
      ${tag('点标题或空白处折叠 · 点节点展开记录')}
    </div>
    ${folded ? '' : `<div class="timeline-flow" data-action="toggle-timeline-flow" title="点击空白处折叠流程图">
      ${all.map((p, i) => `<div class="tf-wrap">
        <div class="tf-node ${p.current ? 'current' : (state.historyOpen === p.id ? 'on' : '')}" ${p.current ? '' : `data-action="toggle-history" data-id="${esc(p.id)}"`}>
          <span class="tf-dot">${ico(p.current ? 'spark' : 'calendar', 'sm')}</span>
          <b>${esc(p.name)}</b><small>${esc(p.dates)}</small>
        </div>
        ${i < all.length - 1 ? '<i class="tf-line">' + ico('arrow', 'sm') + '</i>' : ''}
      </div>`).join('')}
    </div>`}
  </div>`;
}

function renderHistory() {
  const list = state.historyPlans;
  const totalDays = list.reduce((n, p) => n + p.days, 0);
  const totalInsp = list.reduce((n, p) => n + p.inspirations, 0);
  const totalChanges = list.reduce((n, p) => n + p.changes, 0);
  return `
  <div class="page-head">
    <div><h1>历史计划记录</h1><p>我的旅程 / 已完成行程归档 —— 用流程图回看每次旅程的完整闭环，可导出保存</p></div>
    <div class="head-actions">${tag(isBlank() ? '本地归档' : '本地归档 · 预制演示')}
      <div class="export-wrap">
        <button class="btn primary" data-action="toggle-export" aria-expanded="${state.exportOpen}">${ico('route', 'sm')}导出记录${ico('chevron', 'sm')}</button>
        ${exportMenuHtml()}
      </div>
    </div>
  </div>
  ${isBlank() ? '' : historyTimelineHtml()}
  <div class="history-stats">
    <div class="history-stat"><b>${list.length}</b><span>份归档记录</span></div>
    <div class="history-stat"><b>${totalDays}</b><span>累计出行天数</span></div>
    <div class="history-stat"><b>${totalInsp}</b><span>累计主动分享</span></div>
    <div class="history-stat"><b>${totalChanges}</b><span>已处理变化</span></div>
  </div>
  ${list.length ? `<div class="history-list">${list.map(p => {
    const open = state.historyOpen === p.id;
    return `<div class="history-card ${open ? 'open' : ''}">
      <button class="history-main" data-action="toggle-history" data-id="${esc(p.id)}" aria-expanded="${open}">
        <span class="history-ic">${ico('clock')}</span>
        <span class="history-info"><b>${esc(p.name)}</b><small>${esc(p.dates)} · ${p.days} 天 · ${p.members.length} 人 · ${esc(p.city)}</small></span>
        <span class="chip green">${esc(p.status)}</span>
        ${ico('chevron', 'sm')}
      </button>
      ${open ? `<div class="history-detail">
        <button class="flow-fold-toggle sub ${state.flowFold.steps[p.id] ? '' : 'open'}" data-action="toggle-step-flow" data-id="${esc(p.id)}" aria-expanded="${!state.flowFold.steps[p.id]}">${ico('layers')}本次旅程闭环流程${ico('chevron', 'sm')}</button>
        ${state.flowFold.steps[p.id] ? '' : historyFlowHtml(p)}
        <p>${esc(p.summary)}</p>
        <div class="history-tags">${p.highlights.map(h => `<span>${ico('check', 'sm')}${esc(h)}</span>`).join('')}</div>
        <div class="history-fb"><b>${ico('spark', 'sm')}反馈沉淀</b><span>${esc(p.feedback)}</span></div>
        <div class="history-detail-foot">
          <span class="tiny muted">${p.inspirations} 条主动分享 · ${p.changes} 次变化提醒 · 来源：预制演示</span>
          <div class="row" style="gap:8px">
            <button class="btn" data-action="export-one" data-id="${esc(p.id)}">${ico('route', 'sm')}导出此条</button>
            <button class="btn danger" data-action="del-history" data-id="${esc(p.id)}">${ico('trash', 'sm')}删除记录</button>
          </div>
        </div>
      </div>` : ''}
    </div>`;
  }).join('')}</div>` : `<div class="card card-pad history-empty">${ico('clock')}<b>暂无历史计划记录</b><span class="tiny muted">完成行程后，归档记录会出现在这里。</span></div>`}
  <div class="boundary mt16"><div class="mock"><b>${ico('info', 'sm')}关于归档</b><p>${isBlank() ? '还没有任何归档记录。完成并确认过的行程会自动归档到这里，可随时导出或删除。' : '历史记录为预制演示数据；你的删除与编辑已自动保存在本机浏览器，刷新页面不会丢失，可在左下角数据管理中恢复演示数据。'}</p></div><div class="real"><b>${ico('shield', 'sm')}隐私说明</b><p>归档来自你主动确认的行程，不读取系统私有数据；所有保存仅在本机，不上传服务器。</p></div></div>`;
}

function inspTaskHtml(tab) {
  const d = tab.data || {};
  const fields = d.fields || {};
  const isEdit = !!d.id;
  const shot = d.mode === 'shot';
  const previews = d.previews || [];
  const rec = d.recognition;
  const typeOpts = INSP_TYPES.map(([k, name]) => `<option value="${k}" ${fields.type === k ? 'selected' : ''}>${name}</option>`).join('');
  const statusOpts = INSP_STATUS.map(s => `<option ${fields.status === s ? 'selected' : ''}>${s}</option>`).join('');
  return `<section class="card card-pad work-task">
    <div class="work-task-head">
      <div><h3 class="card-title">${ico(isEdit ? 'edit' : 'inbox')}${esc(tab.title)}</h3><p class="tiny muted">${isEdit ? '修改后立即更新归集清单' : '独立草稿，切换标签不会互相覆盖'}</p></div>
      ${tag('独立任务')}
    </div>
    ${!isEdit ? `<div class="mode-tabs">
      <button class="mode-tab ${!shot ? 'on' : ''}" data-action="tab-insp-mode" data-mode="manual">${ico('edit', 'sm')}手动输入</button>
      <button class="mode-tab ${shot ? 'on' : ''}" data-action="tab-insp-mode" data-mode="shot">${ico('image', 'sm')}截图识别</button>
    </div>` : ''}
    ${shot ? `
      <div class="photo-auth">${ico('shield')}<div><b>截图分享需要你主动授权相册</b><p>只有你点选并确认的截图才会被读取识别，不静默扫描整本相册；授权后可随时撤销。</p></div></div>
      <input id="tabInspImageInput" type="file" accept="image/*" multiple hidden />
      <button class="btn mt12" data-action="tab-pick-insp-images">${ico('image', 'sm')}${previews.length ? '继续选择截图' : '授权并选取截图'}</button>
      ${previews.length ? `<div class="photo-strip mt12">${previews.map((p, i) => `<div class="photo-thumb"><img src="${esc(p.url)}" alt="${esc(p.name)}"/><button data-action="tab-remove-insp-image" data-index="${i}" title="移除">${ico('x', 'sm')}</button></div>`).join('')}</div>
        <div class="tiny muted mt8">已选 ${previews.length} 张 · ${esc(previews.map(p => p.name).join('、'))}</div>` : ''}
      ${previews.length && !rec ? `<button class="btn primary mt12" data-action="tab-recognize-insp">${ico('spark', 'sm')}AI 识别并提取要点</button>` : ''}
      ${rec ? `<div class="recognition-result"><div class="row wrap"><span class="chip green">${ico('spark', 'sm')}AI 识别要点 · 可编辑</span>${tag('预制解析 · 演示', true)}</div><p class="tiny muted">已填入下方内容，确认或修正后再保存。</p></div>` : ''}
    ` : ''}
    <div class="form-grid mt12">
      <div><label>来源类型</label><select id="inspFormType" class="field">${typeOpts}</select></div>
      <div><label>解析状态</label><select id="inspFormStatus" class="field">${statusOpts}</select></div>
      <div class="full"><label>内容</label><textarea id="inspFormText" class="field" placeholder="粘贴一句话、截图要点或票务信息">${esc(fields.text || '')}</textarea></div>
      <div><label>来源</label><input id="inspFormFrom" class="field" value="${esc(fields.from || '我 · 手动输入')}" placeholder="例如：小林 · 微信群"></div>
      <div><label>时间</label><input id="inspFormTime" class="field" value="${esc(fields.time || '刚刚')}" placeholder="例如：刚刚"></div>
    </div>
    <div class="work-task-foot">
      ${isEdit ? `<button class="btn danger" data-action="tab-del-insp">删除灵感</button>` : ''}
      <button class="btn" data-action="tab-close">关闭任务</button>
      <button class="btn primary" data-action="tab-save-insp">${isEdit ? '保存修改' : '添加灵感'}</button>
    </div>
  </section>`;
}

/* ============================================================
   视图 4 · AI 理解（第二层）
   ============================================================ */
function renderUnderstand() {
  if (isBlank()) return blankViewPage('AI 理解', '第二层 · VLM 多模态理解 —— 从分享素材中抽取要素并约束输出',
    '还没有可以理解的素材', '先去灵感归集主动分享一条聊天、截图、收藏或票务，AI 才能抽取时间、地点、人数与偏好。',
    `<button class="btn primary" data-view="inbox">${ico('inbox', 'sm')}去灵感归集</button><button class="btn" data-action="new-trip">${ico('plus', 'sm')}创建旅程</button>`);
  const ed = edited();
  const fields = DATA.extracted.map(f => {
    const val = ed[f.key] !== undefined ? ed[f.key] : f.value;
    return `<div class="kv">
      <label>${esc(f.key)} · 来源 ${esc(f.from)}</label>
      <div class="kv-val">${f.editable ? `<input data-field="${esc(f.key)}" value="${esc(val)}" aria-label="${esc(f.key)}" />` : esc(val)}</div>
      <div class="conf"><i style="width:${Math.round(f.conf * 100)}%"></i></div>
      <div class="conf-label"><span>置信度</span><span>${Math.round(f.conf * 100)}%</span></div>
    </div>`;
  }).join('');

  const json = `{
  <span class="k">"trip"</span>: {
    <span class="k">"city"</span>: <span class="s">"杭州"</span>,
    <span class="k">"dateRange"</span>: <span class="s">"2026-12-05 ~ 2026-12-07"</span>,
    <span class="k">"people"</span>: <span class="n">3</span>,
    <span class="k">"preferences"</span>: [<span class="s">"杭帮菜"</span>, <span class="s">"人文历史"</span>, <span class="s">"早起避峰"</span>],
    <span class="k">"constraints"</span>: [<span class="s">"周一闭馆"</span>, <span class="s">"需预约"</span>]
  },
  <span class="k">"evidence"</span>: [
    { <span class="k">"field"</span>: <span class="s">"交通"</span>, <span class="k">"source"</span>: <span class="s">"票务分享"</span>, <span class="k">"conf"</span>: <span class="n">0.94</span> },
    { <span class="k">"field"</span>: <span class="s">"约束"</span>, <span class="k">"source"</span>: <span class="s">"收藏分享"</span>, <span class="k">"conf"</span>: <span class="n">0.92</span> }
  ],
  <span class="k">"schemaVersion"</span>: <span class="s">"trip.v2"</span>
}`;

  return `
  <div class="page-head">
    <div><h1>AI 理解</h1><p>第二层 · VLM 多模态理解 —— 从分享素材中抽取要素并约束输出</p></div>
    <div class="head-actions">${tag('第二层 · AI 理解核心')}<button class="btn primary" data-view="plan">${ico('route', 'sm')}生成行程方案</button></div>
  </div>

  <div class="card card-pad">
    <div class="card-head"><h3 class="card-title">${ico('spark')}理解流水线</h3><span class="card-sub">结果可核查 · 可修正</span></div>
    <div class="pipeline">
      <div class="pipe-node"><b>用户分享素材</b><span>聊天 / 截图 / 收藏 / 票务</span></div><span class="pipe-arrow">${ico('arrow')}</span>
      <div class="pipe-node hot"><b>VLM 多模态理解</b><span>图文联合识别 · AI 实测</span></div><span class="pipe-arrow">${ico('arrow')}</span>
      <div class="pipe-node"><b>结构化抽取</b><span>时间 / 地点 / 人数 / 偏好</span></div><span class="pipe-arrow">${ico('arrow')}</span>
      <div class="pipe-node"><b>约束校验</b><span>Schema 校验 · 人工修正</span></div>
    </div>
  </div>

  <div class="grid g2 mt16" style="grid-template-columns:minmax(0,1fr) minmax(0,1fr)">
    <div class="card card-pad">
      <div class="card-head"><h3 class="card-title">${ico('wand')}抽取要素</h3><span class="card-sub">点击输入框可直接修正</span></div>
      <div class="kv-grid">${fields}</div>
      <div class="verify-row">${ico('shield', 'sm')}<span>每个字段保留来源引用与置信度，用户修正后同步进入行程生成。</span></div>
      <div class="row mt16"><button class="btn sm" data-action="reset-fields">${ico('refresh', 'sm')}恢复原始抽取结果</button><button class="btn sm primary" data-action="save-fields">${ico('check', 'sm')}保存修正</button></div>
    </div>
    <div class="card card-pad">
      <div class="card-head"><h3 class="card-title">${ico('code')}结构化输出</h3><span class="chip blue">trip.v2 Schema</span></div>
      <div class="code-box">${json}</div>
      <div class="verify-row">${ico('check', 'sm')}<span>Schema 校验通过</span>${tag('AI 真实跑通 · 示例输出', true)}</div>
      <div class="boundary mt16">
        <div class="real"><b>${ico('spark', 'sm')}AI 真实跑通</b><p>灵感抽取、行程生成、变更重排三类 Prompt 已用在线大模型实测验证。</p></div>
        <div class="mock"><b>${ico('info', 'sm')}预制演示</b><p>原型中的具体数值与卡片为预制 JSON，保证断网也能稳定演示。</p></div>
      </div>
    </div>
  </div>`;
}

/* ============================================================
   视图 5 · 行程生成（第三层 · 功能 1）
   ============================================================ */
function renderPlan() {
  if (isBlank()) return blankViewPage('行程生成', '第三层 · 功能一 —— 把地图路线、天气、日历落位为可执行方案',
    '还没有行程可以生成', '先创建一段旅程并补充灵感，AI 才会按日期把安排落位到每一天。',
    `<button class="btn primary" data-action="new-trip">${ico('plus', 'sm')}创建旅程</button><button class="btn" data-view="inbox">${ico('inbox', 'sm')}去灵感归集</button>`);
  return `
  <div class="page-head">
    <div><h1>行程生成</h1><p>第三层 · 功能一 —— 把地图路线、天气、日历落位为可执行方案</p></div>
    <div class="head-actions">${tag('第三层 · 功能输出')}<button class="btn primary" data-action="adopt-plan">${ico('check', 'sm')}采纳这套方案</button></div>
  </div>

  <div class="card card-pad">
    <div class="card-head"><h3 class="card-title">${ico('users')}多人偏好汇总</h3><span class="card-sub">来自 AI 理解的结构化要素</span></div>
    <div class="pref-tags">${DATA.preferences.map(p => `<span class="chip green">${ico('check', 'sm')}${esc(p)}</span>`).join('')}</div>
    <div class="divider"></div>
    <div class="row wrap" style="gap:8px"><span class="small muted">落位依据：</span><span class="chip blue">${ico('pin', 'sm')}地图路线</span><span class="chip blue">${ico('cloud', 'sm')}天气</span><span class="chip blue">${ico('calendar', 'sm')}日历</span>${tag('地图/天气/日历为标注模拟数据')}</div>
  </div>

  <div class="grid mt16" style="gap:18px">
    ${DATA.days.map(d => `
      <div class="plan-day">
        <div class="plan-day-head">
          <div class="row"><span class="chip green">${d.label}</span><b>${d.date.slice(5).replace('-', ' / ')} ${d.weekday}</b><span class="chip ${d.weather === 'rain' ? 'orange' : 'blue'}">${d.weatherText}</span></div>
          <span class="card-sub">${d.items.length} 项 · 共 ${d.items.filter(i => !i.affected).length} 项可直接执行</span>
        </div>
        <div class="plan-body">
          <div>${d.items.map(it => `<div class="plan-row"><span class="plan-time">${it.time}</span><div><b>${esc(it.title)} <span class="chip ${it.tagClass}">${esc(it.tag)}</span></b><p>${esc(it.desc)} · ${esc(it.place)} · ${it.meta.join(' / ')}</p></div></div>`).join('')}
            <div class="score-bar"><span>偏好匹配度</span><i><b style="width:${d.weather === 'rain' ? 78 : 92}%"></b></i><em>${d.weather === 'rain' ? '78%' : '92%'}</em></div>
          </div>
          ${mapSvg('mini-map')}
        </div>
      </div>`).join('')}
  </div>

  <div class="card card-pad mt16">
    <div class="card-head"><h3 class="card-title">${ico('bell')}已知风险与后续动作</h3></div>
    <div class="impact"><span class="impact-chip">12/06 降雨 · 2 项户外受影响</span><span class="impact-arrow">${ico('arrow', 'sm')}</span><span class="impact-chip">12/07 周一闭馆 · 1 项受影响</span><span class="impact-arrow">${ico('arrow', 'sm')}</span><span class="chip green">已生成替代方案</span></div>
    <div class="row mt16"><button class="btn accent" data-view="alerts">${ico('bell', 'sm')}查看变化提醒与替代方案</button><span class="small muted">涉及支付、退订、发消息的操作一律由你本人执行</span></div>
  </div>`;
}

/* ============================================================
   视图 6 · 变化提醒（第三层 · 功能 2）
   ============================================================ */
function renderAlerts() {
  if (!DATA.alerts.length) return blankViewPage('变化提醒', '第三层 · 功能二 —— 延误 / 天气 / 闭馆的影响分析与替代方案',
    '暂时没有变化提醒', '有行程安排之后，天气突变、场馆闭馆这类变化会在这里给出影响分析与替代方案。',
    `<button class="btn primary" data-view="today">${ico('calendar', 'sm')}去看今日计划</button>`);
  const a = DATA.alerts[state.alertIndex];
  return `
  <div class="page-head">
    <div><h1>变化提醒</h1><p>第三层 · 功能二 —— 延误 / 天气 / 闭馆的影响分析与替代方案</p></div>
    <div class="head-actions">${tag('第三层 · 功能输出')}<button class="btn primary" data-view="confirm">${ico('check', 'sm')}去确认方案</button></div>
  </div>

  <div class="grid g2">
    ${DATA.alerts.map((x, i) => `<div class="alert-card ${x.level === 'mid' ? 'warn' : ''}" style="cursor:pointer;${i === state.alertIndex ? 'box-shadow:0 0 0 3px rgba(232,112,79,.12)' : ''}" data-action="select-alert" data-index="${i}">
      <div class="alert-head"><div class="alert-icon">${ico(x.icon)}</div><div><b>${esc(x.title)}</b><p>${esc(x.sub)}</p></div><span class="spacer"></span><span class="chip ${x.level === 'high' ? 'orange' : 'amber'}">${x.level === 'high' ? '高影响' : '中影响'}</span></div>
      <div class="impact"><span class="impact-chip">${esc(x.impacts[0])}</span>${x.impacts.length > 1 ? `<span class="impact-arrow">${ico('arrow', 'sm')}</span><span class="impact-chip">${esc(x.impacts[1])}</span>` : ''}</div>
      <p class="small muted mt12" style="margin-bottom:0">${esc(x.impactText)} · 点击查看分析</p>
    </div>`).join('')}
  </div>

  <div class="card card-pad mt16">
    <div class="card-head"><h3 class="card-title">${ico('info')}影响分析 · ${esc(a.title)}</h3>${tag(a.level === 'high' ? '公开天气 API · 标注模拟' : '收藏信息 + 场馆公告 · 预制')}</div>
    <div class="api-row"><div class="alert-icon">${ico(a.icon)}</div><div><b class="small">变更原因</b><span class="tiny muted">${esc(a.cause)}</span></div></div>
    <div class="impact mt16">${a.impacts.map((x, i) => `${i ? `<span class="impact-arrow">${ico('arrow', 'sm')}</span>` : ''}<span class="impact-chip">${esc(x)}</span>`).join('')}<span class="impact-arrow">${ico('arrow', 'sm')}</span><span class="chip green">需要替代方案</span></div>
    <div class="divider"></div>
    <div class="card-head"><h3 class="card-title">${ico('wand')}AI 生成的替代方案</h3><span class="card-sub">评分基于偏好匹配、转场时间与可执行性</span></div>
    <div class="grid g2">${a.alternatives.map(o => `
      <div class="alt-option ${state.selectedAlt[a.id] === o.id ? 'on' : ''}" data-action="select-alt" data-alert="${a.id}" data-alt="${o.id}">
        <h4><span class="alt-radio"></span>${esc(o.title)}${o.recommended ? '<span class="chip green">推荐</span>' : ''}</h4>
        <p>${esc(o.desc)}</p>
        <div class="row wrap mt12">${o.tags.map(t => `<span class="chip gray">${esc(t)}</span>`).join('')}<span class="spacer"></span><b class="small" style="color:var(--primary)">${o.score} 分</b></div>
        <div class="score-bar"><span>匹配度</span><i><b style="width:${o.score}%"></b></i><em>${o.score}%</em></div>
      </div>`).join('')}</div>
    <div class="row mt20"><button class="btn primary" data-action="goto-confirm">${ico('check', 'sm')}确认该替代方案并同步同行人</button><span class="small muted">确认后才会进入共享行程，敏感操作由本人执行</span></div>
  </div>`;
}

/* ============================================================
   视图 7 · 用户确认（第三层 · 功能 3）
   ============================================================ */
function renderConfirm() {
  if (isBlank()) return blankViewPage('用户确认', '第三层 · 功能三 —— 你确认后同步同行人，敏感操作一律本人执行',
    '还没有待确认的方案', '等行程生成并出现变化提醒后，替代方案会在这里等待你本人确认，AI 不会替你执行任何敏感操作。',
    `<button class="btn primary" data-view="today">${ico('calendar', 'sm')}去看今日计划</button>`);
  const chosen = DATA.alerts.map(a => {
    const opt = a.alternatives.find(o => o.id === state.selectedAlt[a.id]) || a.alternatives[0];
    return { title: a.title, result: a.result, opt: opt.title };
  });
  return `
  <div class="page-head">
    <div><h1>用户确认</h1><p>第三层 · 功能三 —— 你确认后同步同行人，敏感操作一律本人执行</p></div>
    <div class="head-actions">${tag('第三层 · 功能输出')}${state.confirmed ? '<span class="chip green">已确认 · 闭环完成</span>' : ''}</div>
  </div>

  <div class="confirm-hero">
    <div>${ico('shield', 'lg')}</div>
    <div><b>最后一步始终在你手里</b><p>AI 只提供方案与影响分析；确认、同步、支付、退订、发消息都由你本人决定和执行。</p></div>
  </div>

  <div class="grid g2 mt16">
    <div class="card card-pad">
      <div class="card-head"><h3 class="card-title">${ico('route')}待确认的替代方案</h3><span class="card-sub">共 ${chosen.length} 项</span></div>
      ${chosen.map(c => `<div class="mini-item"><div><b>${esc(c.title)}</b><span>${esc(c.opt)}</span><div class="small mt8">${ico('arrow', 'sm')} ${esc(c.result)}</div></div><span class="spacer"></span><span class="chip ${state.confirmed ? 'green' : 'orange'}">${state.confirmed ? '已生效' : '待确认'}</span></div>`).join('')}
      <button class="btn primary mt16" data-action="confirm-plan" ${state.confirmed ? 'disabled' : ''}>${ico('check', 'sm')}${state.confirmed ? '已确认方案' : '确认方案并同步同行人'}</button>
    </div>
    <div class="card card-pad">
      <div class="card-head"><h3 class="card-title">${ico('users')}同步同行人</h3><span class="card-sub">确认后自动同步行程变更</span></div>
      <div class="sync-list">${DATA.syncMembers.map(m => `<div class="sync-item"><span class="av ${m.cls}">${m.initial}</span><div><b>${m.name}</b><div class="tiny muted">${esc(m.state)}</div></div><span class="spacer"></span><span class="sync-state">${state.confirmed ? '已同步' : '待同步'}</span></div>`).join('')}</div>
      <div class="divider"></div>
      <div class="card-head"><h3 class="card-title">${ico('lock')}敏感操作 · 本人执行</h3></div>
      ${DATA.sensitiveOps.map(o => `<button class="sensitive" style="width:100%;text-align:left;background:none;border:1px solid #EAD9B6;border-radius:11px;margin-bottom:9px;cursor:pointer" data-action="sensitive" data-title="${esc(o.title)}"><span class="alert-icon" style="background:var(--amber-soft);color:var(--amber)">${ico(o.icon)}</span><div><b>${esc(o.title)}</b><p>${esc(o.desc)}</p></div></button>`).join('')}
    </div>
  </div>

  <div class="card card-pad mt16">
    <div class="card-head"><h3 class="card-title">${ico('refresh')}反馈调整 · 闭环的最后一环</h3><span class="card-sub">你的反馈会回流到下一次行程生成</span></div>
    ${loopStrip(true)}
    <div class="divider"></div>
    <div class="feedback-box">
      <div class="row wrap mb8"><span class="chip green">快捷反馈</span>${DATA.feedbackSamples.map(f => `<button class="btn sm" data-action="sample-feedback" data-text="${esc(f)}">${esc(f.slice(0, 16))}…</button>`).join('')}</div>
      <textarea id="feedbackInput" placeholder="说说这次调整是否合适，例如：雨天方案很合适，但茶席希望订在室内…">${esc(state.feedback)}</textarea>
      <div class="row mt12"><button class="btn primary" data-action="send-feedback">${ico('send', 'sm')}提交反馈，完成闭环</button><span class="small muted">提交后反馈将回到「理解需求」阶段用于下次优化</span></div>
    </div>
    ${state.loopStep >= 4 ? `<div class="done-stamp mt16">${ico('check')}<div><b>完整闭环已走通</b><div class="small">理解需求 → 提供方案 → 用户行动 → 反馈调整 → 回到理解需求</div></div></div>` : ''}
  </div>`;
}

/* ============================================================
   视图 8 · 三层架构
   ============================================================ */
function renderArch() {
  const layerColors = ['green', 'violet', 'orange'];
  return `
  <div class="page-head">
    <div><h1>三层架构</h1><p>数据接入 → AI 理解 → 功能输出，底部以完整闭环贯穿</p></div>
    <div class="head-actions">${tag('图 1 · 软件板块流程图')}<button class="btn" data-view="tech">查看技术路线 ${ico('arrow', 'sm')}</button></div>
  </div>

  <div class="card card-pad">
    <div class="card-head"><h3 class="card-title">${ico('layers')}软件板块流程图</h3><span class="card-sub">三层结构 · 用户知情权与控制权全程保留</span></div>
    ${DATA.layers.map((l, i) => `
      ${i ? `<div class="arch-arrow"><div class="line"></div><span>向下流转</span>${ico('chevron', 'sm')}<div class="line"></div></div>` : ''}
      <div class="layer-card">
        <span class="layer-num">${l.num}</span>
        <div class="layer-body">
          <span class="layer-tag chip ${layerColors[i]}">${esc(l.tag)}</span>
          <h3>${esc(l.title)}</h3>
          <p>${esc(l.desc)}</p>
          <div class="divider"></div>
          <div class="grid g3">${l.entries.map(e => `<div class="entry">${ico(e.icon)}<div><b>${esc(e.title)}</b><span>${esc(e.desc)}</span></div></div>`).join('')}</div>
        </div>
      </div>`).join('')}
  </div>

  <div class="closed-loop mt16">
    <h3>完整闭环 · 对应赛题通用要求</h3>
    <p>三层不是单向流水线，而是由底部闭环持续驱动：每次用户行动与反馈都会回流到需求理解。</p>
    <div class="loop-grid">${DATA.loopSteps.map((s, i) => `<div class="loop-cell"><b>${i + 1}. ${esc(s.name)}</b><span>${esc(s.desc)}</span><br/><em>${['主动分享 · VLM 抽取', '行程生成 · 替代方案', '确认 · 同步 · 本人执行', '回流优化 · 再次理解'][i]}</em></div>`).join('')}</div>
    <div class="row mt16" style="gap:8px">${ico('refresh', 'sm')}<span class="small" style="opacity:.85">在原型中可实际走通：灵感归集 → AI 理解 → 行程生成 → 变化提醒 → 用户确认 → 提交反馈</span><button class="btn sm" style="background:rgba(255,255,255,.16);border-color:rgba(255,255,255,.3);color:#fff" data-view="inbox">从第一步开始</button></div>
  </div>

  <div class="grid g3 mt16">
    <div class="card card-pad"><div class="card-head"><h3 class="card-title">${ico('lock')}隐私边界</h3></div><p class="small muted">第一层明确不静默读取系统私有数据；聊天、截图、收藏、票务由用户逐条主动分享，图片识别仅在用户授权后读取所选照片。</p></div>
    <div class="card card-pad"><div class="card-head"><h3 class="card-title">${ico('shield')}可核查可修正</h3></div><p class="small muted">第二层通过 Schema 约束输出，结构化字段带来源与置信度，用户可逐项修正后再进入行程生成。</p></div>
    <div class="card card-pad"><div class="card-head"><h3 class="card-title">${ico('users')}人始终在环内</h3></div><p class="small muted">第三层只输出方案与影响分析；涉及支付、退订、发消息的敏感操作一律由用户本人执行。</p></div>
  </div>`;
}

/* ============================================================
   视图 9 · 技术路线
   ============================================================ */
function renderTech() {
  return `
  <div class="page-head">
    <div><h1>技术路线</h1><p>高保真原型 + 在线大模型实测 + 预制数据演示 · 明确区分真实与演示边界</p></div>
    <div class="head-actions">${tag('轻量化技术路线')}<button class="btn" data-view="arch">返回三层架构 ${ico('arrow', 'sm')}</button></div>
  </div>

  <div class="grid g3">
    ${DATA.techRoutes.map(t => `<div class="tech-col">
      <div class="tech-index">${t.index} / 03</div>
      <h3>${esc(t.title)}</h3><p>${esc(t.sub)}</p>
      <div class="tech-list">${t.items.map(x => `<div class="tech-item"><span class="dot"></span><span>${esc(x)}</span></div>`).join('')}</div>
    </div>`).join('')}
  </div>

  <div class="card card-pad mt16">
    <div class="card-head"><h3 class="card-title">${ico('spark')}AI 能力层 · 三类真实跑通的 Prompt</h3><span class="card-sub">在线大模型实测验证技术可行性</span></div>
    <div class="grid g3">${DATA.prompts.map(p => `<div class="prompt-card"><div class="prompt-head"><b>${esc(p.title)}</b><span class="chip blue">已实测</span></div><div class="prompt-body">${p.body}</div></div>`).join('')}</div>
    <div class="verify-row mt16">${ico('info', 'sm')}<span>说明：原型页面中的具体行程、数值与时间为预制演示数据；Prompt 结构与技术链路为真实跑通内容。</span></div>
  </div>

  <div class="card card-pad mt16">
    <div class="card-head"><h3 class="card-title">${ico('layers')}数据来源对照表</h3><span class="card-sub">逐项标注，不混淆真实与演示</span></div>
    <table class="data-table">
      <thead><tr><th>数据项</th><th>获取方式</th><th>性质标注</th><th>原型呈现</th></tr></thead>
      <tbody>${DATA.sourceTable.map(s => `<tr><td><b>${esc(s.item)}</b></td><td>${esc(s.source)}</td><td><span class="chip ${s.real ? 'blue' : 'gray'}">${esc(s.type)}</span></td><td>${s.real ? 'AI 实测 / API 标注' : '预制 JSON / 卡片'}</td></tr>`).join('')}</tbody>
    </table>
  </div>

  <div class="boundary mt16">
    <div class="real"><b>${ico('spark', 'sm')}AI 真实跑通的部分</b><p>灵感抽取、行程生成、变更重排三类 Prompt 在在线大模型工具中真实执行；结构化输出遵循固定 Schema，含字段来源与置信度。</p></div>
    <div class="mock"><b>${ico('info', 'sm')}预制演示的部分</b><p>两套行程、变更方案卡片、解析结果 JSON 均为预制数据；地图、天气、日历以真实 API 截图或标注来源的模拟数据呈现，保证演示稳定且可复现。</p></div>
  </div>`;
}

/* ============================================================
   渲染与事件
   ============================================================ */
const RENDERERS = {
  home: renderHome, today: renderToday, inbox: renderInbox, history: renderHistory,
  understand: renderUnderstand, plan: renderPlan, alerts: renderAlerts,
  confirm: renderConfirm, arch: renderArch, tech: renderTech
};

function render() {
  const cfg = VIEWS[state.view];
  $('#viewTitle').textContent = cfg.title;
  $('#crumb').textContent = cfg.crumb;
  const pill = $('.trip-pill span');
  if (pill) pill.textContent = state.tripId === 'new' ? '尚未创建旅程' : DATA.meta.tripName;
  const av = $('.topbar .avatar-stack');
  if (av) {
    av.innerHTML = DATA.meta.members.map((m, i) => `<span class="av av-${(i % 3) + 1}">${m[0]}</span>`).join('');
    av.title = `同行人：${DATA.meta.members.join('、')} · 点击管理`;
  }
  // 侧边栏徽标跟随真实数据，新用户不再显示预制数字
  const dayNow = DATA.days[state.dayIndex] || DATA.days[0] || { items: [] };
  [['today', (dayNow.items || []).length], ['inbox', allInspirations().length]].forEach(([view, n]) => {
    const badge = document.querySelector(`.nav-item[data-view="${view}"] .nav-badge`);
    if (!badge) return;
    badge.textContent = n > 0 ? n : '';
    badge.hidden = !(n > 0);
  });
  const pop = $('#tripPop');
  if (pop && !pop.hidden) renderTripPop();
  document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.view === state.view));
  const alertDot = $('#alertDot');
  if (alertDot) alertDot.classList.toggle('off', state.confirmed || !DATA.alerts.length);
  const html = RENDERERS[state.view]();
  $('#view').innerHTML = html;
  $('#view').scrollTop = 0;
  window.scrollTo({ top: 0, behavior: 'smooth' });
  $('#sidebar').classList.toggle('open', state.sidebarOpen);
  if (state.view === 'home') updateLiveBar();
  const note = $('#sourceNote');
  if (note) note.textContent = isBlank()
    ? '当前是全新账号 · 内容全部由你自己添加 · 数据仅保存在本机浏览器'
    : (state.live.weather && state.live.weather.live
      ? '实时天气按当前/所选地点自动刷新（每 5 分钟）· 预警为实时预报规则推导 · 其余为标注的预制演示数据'
      : '数据来源：预制演示数据（标注来源） · 天气/日历为离线回退');
  saveState(); // 任何数据变更后都会随渲染自动落盘
}

function navigate(view) {
  if (!VIEWS[view]) return;
  state.view = view;
  state.sidebarOpen = false;
  render();
}

document.addEventListener('click', (e) => {
  const pop = $('#tripPop');
  if (pop && !pop.hidden && !e.target.closest('.trip-switcher')) pop.hidden = true;

  const nav = e.target.closest('[data-view]');
  if (nav) { navigate(nav.dataset.view); return; }

  const el = e.target.closest('[data-action]');
  if (!el) {
    if (state.workMenuOpen || state.workAllOpen || state.exportOpen) {
      state.workMenuOpen = false; state.workAllOpen = false; state.exportOpen = false; render(); return;
    }
    if (!e.target.closest('.modal')) closeModal();
    return;
  }
  const a = el.dataset.action;
  switch (a) {
    case 'toggle-sidebar': state.sidebarOpen = !state.sidebarOpen; $('#sidebar').classList.toggle('open', state.sidebarOpen); break;
    case 'reset-saved':
    case 'manage-data':
      openDataManage();
      break;
    case 'load-demo': loadDemoData(); break;
    case 'hard-refresh': hardRefreshApp(); break;
    case 'wipe-to-new':
      openModal({
        title: '清空为全新用户',
        body: '将删除自建行程、灵感、计划、归档与草稿，回到刚注册的状态。此操作不可撤销。',
        confirmText: '确认清空',
        onConfirm: wipeToNewUser
      });
      break;
    case 'save-trip': saveTrip(); break;
    case 'toggle-trips': {
      const p = $('#tripPop');
      p.hidden = !p.hidden;
      if (!p.hidden) renderTripPop();
      el.setAttribute('aria-expanded', String(!p.hidden));
      break;
    }
    case 'switch-trip': switchTrip(el.dataset.trip); break;
    case 'new-trip':
      $('#tripPop').hidden = true;
      openTripForm();
      break;
    case 'add-item': newItemTask(-1); break;
    case 'work-new-item': newItemTask(-1); break;
    case 'work-new-insp': newInspTask(null); break;
    case 'work-new-shot': {
      const tab = newInspTask(null);
      tab.data.mode = 'shot'; render();
      break;
    }
    case 'work-new-day':
      state.activeWorkTab.today = 'today-main'; state.workMenuOpen = false; render();
      toast('已切回计划总览');
      break;
    case 'toggle-work-menu': state.workMenuOpen = !state.workMenuOpen; state.workAllOpen = false; render(); break;
    case 'toggle-work-collapse': {
      const p = el.dataset.page;
      state.workCollapsed[p] = !state.workCollapsed[p];
      state.workMenuOpen = false; state.workAllOpen = false;
      render();
      break;
    }
    case 'toggle-work-all': state.workAllOpen = !state.workAllOpen; state.workMenuOpen = false; render(); break;
    case 'switch-work-tab': switchWorkTab(el.dataset.page, el.dataset.id); break;
    case 'close-work-tab': closeWorkTab(el.dataset.page, el.dataset.id); break;
    case 'work-del-tab': {
      const p = el.dataset.page;
      const tab = activeTab(p);
      if (!tab || tab.id === `${p}-main`) { toast('总览标签不能删除'); break; }
      if (tab.dirty) {
        openModal({
          title: '删除任务',
          body: `「${esc(tab.title)}」有未保存的草稿，确定删除吗？`,
          confirmText: '确认删除',
          onConfirm: () => { closeWorkTab(p, tab.id); toast('任务已删除'); }
        });
      } else {
        closeWorkTab(p, tab.id);
        toast('任务已删除');
      }
      break;
    }
    case 'toggle-history': state.historyOpen = state.historyOpen === el.dataset.id ? null : el.dataset.id; render(); break;
    case 'toggle-timeline-flow': state.flowFold.timeline = !state.flowFold.timeline; render(); break;
    case 'toggle-step-flow': {
      const id = el.dataset.id;
      if (!id) break;
      state.flowFold.steps[id] = !state.flowFold.steps[id];
      render();
      break;
    }
    case 'toggle-export': state.exportOpen = !state.exportOpen; state.workMenuOpen = false; state.workAllOpen = false; render(); break;
    case 'export-history': exportHistory(el.dataset.format || 'json'); break;
    case 'export-one': exportHistory('json', el.dataset.id); break;
    case 'del-history': {
      const id = el.dataset.id;
      const rec = state.historyPlans.find(x => x.id === id);
      if (!rec) break;
      openModal({
        title: '删除历史计划记录',
        body: `确定删除「${esc(rec.name)}」的归档记录吗？删除结果会保存在本机，刷新页面不会恢复。`,
        confirmText: '确认删除',
        onConfirm: () => {
          state.historyPlans = state.historyPlans.filter(x => x.id !== id);
          if (state.historyOpen === id) state.historyOpen = null;
          render(); toast('历史记录已删除');
        }
      });
      break;
    }
    case 'tab-add-mode': {
      const tab = activeTab('today'); if (tab.kind !== 'item') return;
      captureActiveTab(); tab.data.mode = el.dataset.mode; tab.data.recognition = null; render();
      break;
    }
    case 'tab-insp-mode': {
      const tab = activeTab('inbox'); if (tab.kind !== 'insp') return;
      captureActiveTab(); tab.data.mode = el.dataset.mode; tab.data.recognition = null; render();
      break;
    }
    case 'tab-pick-images': { const input = document.getElementById('tabImageInput'); if (input) input.click(); break; }
    case 'tab-pick-insp-images': { const input = document.getElementById('tabInspImageInput'); if (input) input.click(); break; }
    case 'tab-remove-image': {
      const tab = activeTab('today'); if (tab.kind !== 'item') return;
      tab.data.previews.splice(+el.dataset.index, 1); tab.data.recognition = null; render();
      break;
    }
    case 'tab-remove-insp-image': {
      const tab = activeTab('inbox'); if (tab.kind !== 'insp') return;
      tab.data.previews.splice(+el.dataset.index, 1); tab.data.recognition = null; render();
      break;
    }
    case 'tab-recognize': {
      const tab = activeTab('today'); if (tab.kind !== 'item' || !tab.data.previews.length) { toast('请先选取照片'); return; }
      captureActiveTab();
      const seed = tab.data.previews.map(p => p.name).join('').length;
      const rec = AI_PRESETS[seed % AI_PRESETS.length];
      tab.data.recognition = rec;
      tab.data.fields = { ...(tab.data.fields || {}), time: rec.time, tag: rec.tag, title: rec.title, place: rec.place, meta: (rec.meta || []).join('，'), desc: rec.desc };
      tab.dirty = true; render(); toast('AI 已识别图片要素，请确认或修正');
      break;
    }
    case 'tab-recognize-insp': {
      const tab = activeTab('inbox'); if (tab.kind !== 'insp' || !tab.data.previews.length) { toast('请先授权并选取截图'); return; }
      captureActiveTab();
      const seed = tab.data.previews.map(p => p.name).join('').length;
      const rec = INSP_PRESETS[seed % INSP_PRESETS.length];
      tab.data.recognition = rec;
      tab.data.fields = { ...(tab.data.fields || {}), type: 'image', text: rec.text, from: rec.from };
      tab.dirty = true; render(); toast('AI 已提取截图要点，请确认或修正');
      break;
    }
    case 'tab-close': closeWorkTab(state.view, activeTab(state.view).id); break;
    case 'tab-save-item': saveItemTask(activeTab('today').id); break;
    case 'tab-save-insp': saveInspTask(activeTab('inbox').id); break;
    case 'tab-del-item': {
      const tab = activeTab('today'); if (tab.kind !== 'item' || tab.data.index < 0) return;
      const day = DATA.days[tab.data.dayIndex] || DATA.days[0];
      const idx = tab.data.index; const item = day.items[idx]; if (!item) return;
      openModal({
        title: '删除安排', body: `确定从时间轴删除「${esc(item.title)}」吗？之后仍可重新添加。`, confirmText: '确认删除',
        onConfirm: () => { day.items.splice(idx, 1); closeWorkTab('today', tab.id); toast('安排已删除'); }
      });
      break;
    }
    case 'tab-del-insp': {
      const tab = activeTab('inbox'); if (tab.kind !== 'insp' || !tab.data.id) return;
      const target = inspById(tab.data.id); if (!target) return;
      openModal({
        title: '删除灵感', body: `确定删除这条「${esc(target.typeName)}」吗？删除后仍可重新添加。`, confirmText: '确认删除',
        onConfirm: () => {
          const list = allInspirations(); const i = list.findIndex(x => x.id === tab.data.id);
          if (i >= 0) list.splice(i, 1);
          closeWorkTab('inbox', tab.id); toast('灵感已删除');
        }
      });
      break;
    }
    case 'edit-item': newItemTask(+el.dataset.index); break;
    case 'del-item': {
      const idx = +el.dataset.index;
      const day = DATA.days[state.dayIndex];
      const item = day.items[idx];
      if (!item) return;
      openModal({
        title: '删除安排',
        body: `确定从时间轴删除「${esc(item.title)}」吗？之后仍可重新添加。`,
        confirmText: '确认删除',
        onConfirm: () => { day.items.splice(idx, 1); render(); toast('安排已删除'); }
      });
      break;
    }
    case 'save-item': saveItemForm(+el.dataset.index); break;
    case 'toggle-location': toggleLocation(); break;
    case 'geo-help': showGeoHelp(); break;
    case 'open-new-window': {
      try {
        const w = window.open(typeof location !== 'undefined' ? location.href : './index.html', '_blank');
        if (!w) throw new Error('blocked');
        closeModal();
      } catch (e) {
        toast('浏览器阻止了新窗口，请手动把地址栏链接复制到浏览器打开');
      }
      break;
    }
    case 'goto-place':
      closeModal();
      navigate('home');
      { const card = $('#placeQueryCard'); if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      break;
    case 'retry-location': closeModal(); toggleLocation(); break;
    case 'query-place': queryPlace(); break;
    case 'quick-place': {
      const name = el.dataset.name;
      const inp = $('#placeInput');
      if (inp) inp.value = name;
      state.placeInput = name;
      queryPlace();
      break;
    }
    case 'reset-place': resetPlace(); break;
    case 'open-members': openMembers(); break;
    case 'invite-member':
      closeModal(); toast('邀请链接已生成（演示），可发送给同行人');
      break;
    case 'remove-member': {
      const name = el.dataset.name;
      DATA.meta.members = DATA.meta.members.filter(m => m !== name);
      DATA.syncMembers = DATA.syncMembers.filter(m => m.name !== name);
      closeModal(); openMembers(); render(); toast(`已移除同行人「${name}」`);
      break;
    }
    case 'close-modal': closeModal(); break;
    case 'modal-confirm': { const fn = $('#modalRoot')._onConfirm; closeModal(); if (fn) fn(); break; }
    case 'set-day': state.dayIndex = +el.dataset.day; render(); break;
    case 'share-type':
      state.shareType = el.dataset.type;
      state.inspRecognition = null;
      render();
      break;
    case 'add-insp-form': newInspTask(null); break;
    case 'edit-insp': newInspTask(el.dataset.id); break;
    case 'save-insp': saveInspForm(el.dataset.id || null); break;
    case 'pick-insp-images': {
      const input = document.getElementById('inspImageInput');
      if (input) input.click();
      break;
    }
    case 'remove-insp-image':
      state.inspPreviews.splice(+el.dataset.index, 1);
      state.inspRecognition = null;
      render();
      break;
    case 'recognize-insp-images': {
      if (!state.inspPreviews.length) { toast('请先授权并选取截图'); return; }
      const seed = state.inspPreviews.map(p => p.name).join('').length;
      state.inspRecognition = INSP_PRESETS[seed % INSP_PRESETS.length];
      render();
      toast('AI 已提取截图要点，请确认或修正');
      break;
    }
    case 'add-insp': {
      const inp = $('#shareInput');
      const text = inp && inp.value.trim();
      if (!text) { toast('请先输入或粘贴一条灵感内容'); return; }
      if (state.shareType === 'image' && !state.inspPreviews.length) { toast('截图分享请先授权并选取截图'); return; }
      const map = { chat: ['聊天分享', '我 · 手动输入', 'chat'], image: ['截图分享', '我 · 授权截图', 'image'], bookmark: ['收藏分享', '我 · 手动输入', 'bookmark'], ticket: ['票务分享', '我 · 订单信息', 'ticket'] };
      const [typeName, from, type] = map[state.shareType];
      allInspirations().unshift({ id: 'custom-' + Date.now(), type, typeName, text, from, time: '刚刚', status: '待解析', source: '用户主动分享', custom: true });
      state.inspPreviews = []; state.inspRecognition = null; state.inspDraft = '';
      toast('灵感已归集，可随时编辑或删除');
      render();
      break;
    }
    case 'del-insp': {
      const id = el.dataset.id;
      const target = inspById(id);
      if (!target) return;
      openModal({
        title: '删除灵感',
        body: `确定删除这条「${esc(target.typeName)}」吗？删除后仍可重新添加。`,
        confirmText: '确认删除',
        onConfirm: () => {
          const list = allInspirations();
          const i = list.findIndex(x => x.id === id);
          if (i >= 0) list.splice(i, 1);
          render(); toast('灵感已删除');
        }
      });
      break;
    }
    case 'save-fields': toast('修正已保存，将同步到行程生成'); break;
    case 'reset-fields': state.editedByTrip[state.tripId] = {}; render(); toast('已恢复原始抽取结果'); break;
    case 'adopt-plan': toast('方案已采纳，可继续查看变化提醒'); navigate('alerts'); break;
    case 'select-alert': state.alertIndex = +el.dataset.index; render(); break;
    case 'select-alt': state.selectedAlt[el.dataset.alert] = el.dataset.alt; render(); break;
    case 'goto-confirm': navigate('confirm'); break;
    case 'confirm-plan':
      state.confirmed = true;
      if (state.loopStep < 2) state.loopStep = 2;
      render();
      toast('方案已确认，并同步给 2 位同行人');
      break;
    case 'sensitive':
      openModal({
        title: el.dataset.title,
        body: '该操作涉及<strong>相册读取、支付、退订或对外发送消息</strong>，作品不会静默执行。需由你本人授权或确认后完成，完成后可在行程中手动标记结果。',
        confirmText: '由我本人处理'
      });
      break;
    case 'sample-feedback': {
      const t = $('#feedbackInput');
      if (t) { t.value = el.dataset.text; state.feedback = t.value; toast('已填入快捷反馈'); }
      break;
    }
    case 'send-feedback': {
      const t = $('#feedbackInput');
      state.feedback = t ? t.value.trim() : '';
      if (!state.feedback) { toast('请先填写反馈内容'); return; }
      state.loopStep = 4;
      render();
      toast('反馈已提交，完整闭环已走通');
      break;
    }
  }
});

document.addEventListener('input', (e) => {
  if (e.target && /^item(Time|Tag|Title|Place|Meta|Desc)$/.test(e.target.id)) { captureActiveTab(); const t = activeTab('today'); if (t.kind === 'item') t.dirty = true; }
  if (e.target && /^inspForm(Type|Status|Text|From|Time)$/.test(e.target.id)) { captureActiveTab(); const t = activeTab('inbox'); if (t.kind === 'insp') t.dirty = true; }
});

document.addEventListener('change', (e) => {
  if (e.target && e.target.id === 'imageInput') {
    const files = Array.from(e.target.files || []).slice(0, 4);
    if (!files.length) return;
    state.imagePreviews = files.map(f => ({
      name: f.name,
      url: (typeof URL !== 'undefined' && URL.createObjectURL) ? URL.createObjectURL(f) : ''
    }));
    state.recognition = null;
    openAddItemModal();
    toast(`已授权读取 ${files.length} 张所选照片`);
    return;
  }
  if (e.target && e.target.id === 'inspImageInput') {
    const files = Array.from(e.target.files || []).slice(0, 4);
    if (!files.length) return;
    state.inspPreviews = files.map(f => ({
      name: f.name,
      url: (typeof URL !== 'undefined' && URL.createObjectURL) ? URL.createObjectURL(f) : ''
    }));
    state.inspRecognition = null;
    render();
    toast(`已授权读取 ${files.length} 张所选截图`);
    return;
  }
  if (e.target && e.target.id === 'tabImageInput') {
    const tab = activeTab('today'); if (tab.kind !== 'item') return;
    const files = Array.from(e.target.files || []).slice(0, 4);
    if (!files.length) return;
    captureActiveTab();
    tab.data.previews = files.map(f => ({ name: f.name, url: (typeof URL !== 'undefined' && URL.createObjectURL) ? URL.createObjectURL(f) : '' }));
    tab.data.recognition = null; tab.dirty = true; render();
    toast(`已授权读取 ${files.length} 张所选照片`);
    return;
  }
  if (e.target && e.target.id === 'tabInspImageInput') {
    const tab = activeTab('inbox'); if (tab.kind !== 'insp') return;
    const files = Array.from(e.target.files || []).slice(0, 4);
    if (!files.length) return;
    captureActiveTab();
    tab.data.previews = files.map(f => ({ name: f.name, url: (typeof URL !== 'undefined' && URL.createObjectURL) ? URL.createObjectURL(f) : '' }));
    tab.data.recognition = null; tab.dirty = true; render();
    toast(`已授权读取 ${files.length} 张所选截图`);
    return;
  }
  if (e.target && e.target.id === 'shareInput') {
    state.inspDraft = e.target.value;
    state.inspRecognition = null;
    return;
  }
  const f = e.target.closest('[data-field]');
  if (f) { edited()[f.dataset.field] = f.value; toast('字段已修正，点击「保存修正」生效'); }
});

const restored = loadState(); // 恢复本机已保存的编辑与删除，刷新页面不丢失
if (state.customTrip) {
  state.tripId = 'custom';
  DATA = state.customTrip;
} else if (state.demoOn) {
  state.tripId = state.tripId === 'cd' ? 'cd' : 'hz';
  DATA = state.tripId === 'cd' ? DATA_CD : DATA_HZ;
} else {
  state.tripId = 'new';
  DATA = DATA_EMPTY;
}
// 全新用户首次进入：不显示任何预制归档
if (!restored && !state.demoOn && !state.customTrip) {
  state.historyPlans = [];
  state.inspByTrip = {};
  state.customsByTrip = {};
  state.editedByTrip = {};
}
render();
startClock();
fetchLiveWeather();
/* 天气定时自动刷新；定位自动请求授权并记住用户选择 */
if (!window.__weatherTimer) window.__weatherTimer = setInterval(fetchLiveWeather, 5 * 60 * 1000);
if (getGeoPref() !== 'off') toggleLocation(true);

