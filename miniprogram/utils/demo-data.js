/* ============================================================
   同行 · 旅行协作助手 —— 预制演示数据
   所有数据均为演示用途，来源在界面中逐项标注。
   ============================================================ */

const DATA_HZ = {
  meta: {
    tripName: '杭州 · 3天2晚',
    dateRange: '2026.12.05 — 12.07',
    demoDate: '2026-12-05',
    members: ['我', '小林', '阿哲'],
    city: '杭州'
  },

  // 第一层：主动分享录入（逐条由用户分享；图片仅在主动授权后读取所选照片）
  inspirations: [
    {
      id: 'insp-1',
      type: 'chat',
      typeName: '聊天分享',
      text: '「西湖边想吃一顿正经杭帮菜，别去景区门口那种游客店」',
      from: '小林 · 微信群',
      time: '12/01 20:14',
      status: '已解析',
      source: '用户主动分享'
    },
    {
      id: 'insp-2',
      type: 'image',
      typeName: '截图分享',
      text: '小红书攻略截图：「灵隐寺要早去，7:30 前到飞来峰基本不排队」',
      from: '阿哲 · 截图',
      time: '12/01 21:03',
      status: '已解析',
      source: '用户主动分享'
    },
    {
      id: 'insp-3',
      type: 'bookmark',
      typeName: '收藏分享',
      text: '浙江省博物馆之江馆：免费预约参观，每周一闭馆，建议提前 1 天约',
      from: '我 · 浏览器收藏',
      time: '12/02 09:26',
      status: '已解析',
      source: '用户主动分享'
    },
    {
      id: 'insp-4',
      type: 'ticket',
      typeName: '票务分享',
      text: '高铁 G7373 上海虹桥 → 杭州东，12/05 09:40 到站，3 人同行的车票',
      from: '我 · 订单截图',
      time: '11/29 18:40',
      status: '已解析',
      source: '用户主动分享'
    }
  ],

  // 第二层：VLM 抽取后的结构化结果（可核查、可修正）
  extracted: [
    { key: '时间', value: '2026-12-05 ~ 2026-12-07', conf: 0.97, from: '票务 / 收藏', editable: true },
    { key: '地点', value: '杭州（西湖 · 灵隐 · 之江馆）', conf: 0.95, from: '截图 / 收藏', editable: true },
    { key: '人数', value: '3 人同行', conf: 0.99, from: '票务', editable: true },
    { key: '偏好', value: '杭帮菜 · 人文历史 · 早起避峰', conf: 0.86, from: '聊天 / 截图', editable: true },
    { key: '约束', value: '周一闭馆 · 需提前预约', conf: 0.92, from: '收藏', editable: true },
    { key: '交通', value: 'G7373 到站 09:40 · G7374 返程', conf: 0.94, from: '票务', editable: true }
  ],

  preferences: ['杭帮菜', '人文历史', '早起避峰', '轻松不赶', '3人同行'],

  // 天气 / 日历：公开 API 与系统权限（原型中标注为模拟数据）
  weather: {
    '2026-12-05': { icon: 'sun', label: '晴', temp: '8 ~ 15°C', tip: '适合湖边步行，早晚偏凉', source: '公开天气 API（演示标注·模拟）' },
    '2026-12-06': { icon: 'rain', label: '小雨', temp: '6 ~ 11°C', tip: '降雨概率 80%，户外项目建议调整', source: '公开天气 API（演示标注·模拟）' },
    '2026-12-07': { icon: 'cloud', label: '多云', temp: '7 ~ 13°C', tip: '体感舒适，适合室内展馆', source: '公开天气 API（演示标注·模拟）' }
  },

  calendarEvents: [
    { time: '09:40', title: 'G7373 到站', source: '系统日历 · 已授权（示意）' },
    { time: '16:30', title: 'G7374 返程', source: '系统日历 · 已授权（示意）' }
  ],

  days: [
    {
      id: 'd1', date: '2026-12-05', label: 'Day 1', weekday: '周六',
      weather: 'sun', weatherText: '晴 8~15°C',
      items: [
        { time: '09:40', title: '抵达杭州东站', place: '杭州东站', tag: '交通', tagClass: 'blue', desc: 'G7373 到站，3 人集合', meta: ['票务分享', '日历同步'] },
        { time: '11:30', title: '酒店寄存行李', place: '湖滨商圈', tag: '住宿', tagClass: 'gray', desc: '先行李寄存，下午办理入住', meta: ['步行 12 分钟'] },
        { time: '13:00', title: '午餐 · 楼外楼', place: '孤山路 30 号', tag: '杭帮菜', tagClass: 'green', desc: '呼应小林「想吃正经杭帮菜」的分享', meta: ['人均 ¥120', '需取号'] },
        { time: '15:00', title: '断桥 → 白堤步行', place: '西湖景区', tag: '灵感', tagClass: 'violet', desc: '沿湖慢走，符合「轻松不赶」偏好', meta: ['约 2.5 km', '免费'] },
        { time: '18:30', title: '湖滨音乐喷泉', place: '湖滨三公园', tag: '夜间', tagClass: 'amber', desc: '场次以现场公告为准', meta: ['免费', '可取消'] },
        { time: '20:00', title: '河坊街夜逛', place: '清河坊', tag: '自由活动', tagClass: 'gray', desc: '保留弹性时间，随时可回酒店', meta: ['步行可达'] }
      ]
    },
    {
      id: 'd2', date: '2026-12-06', label: 'Day 2', weekday: '周日',
      weather: 'rain', weatherText: '小雨 6~11°C',
      items: [
        { time: '07:30', title: '灵隐寺 · 飞来峰', place: '灵隐景区', tag: '灵感', tagClass: 'violet', desc: '按截图攻略早到避峰', meta: ['门票 ¥45', '预约成功'] },
        { time: '11:30', title: '午餐 · 素斋', place: '灵隐寺内', tag: '餐饮', tagClass: 'green', desc: '就近用餐，减少雨天转场', meta: ['人均 ¥60'] },
        { time: '14:00', title: '西湖环湖骑行', place: '西湖环湖绿道', tag: '受影响', tagClass: 'orange', affected: true, desc: '原定户外项目，降雨将明显影响体验', meta: ['约 8 km', '建议调整'] },
        { time: '17:00', title: '龙井村品茶', place: '龙井村', tag: '受影响', tagClass: 'orange', affected: true, desc: '山路湿滑，转场时间变长', meta: ['打车 20 分钟'] },
        { time: '19:30', title: '晚餐 · 杭帮菜', place: '湖滨商圈', tag: '餐饮', tagClass: 'green', desc: '回市区用餐，交通便利', meta: ['已收藏 2 家'] }
      ]
    },
    {
      id: 'd3', date: '2026-12-07', label: 'Day 3', weekday: '周一',
      weather: 'cloud', weatherText: '多云 7~13°C',
      items: [
        { time: '09:30', title: '浙江省博物馆之江馆', place: '之江文化中心', tag: '受影响', tagClass: 'orange', affected: true, desc: '收藏信息提示「周一闭馆」，需调整', meta: ['免费预约', '周一闭馆'] },
        { time: '12:00', title: '午餐 · 知味观', place: '湖滨总店', tag: '杭帮菜', tagClass: 'green', desc: '返程前最后一餐', meta: ['人均 ¥80'] },
        { time: '14:00', title: '京杭大运河游船', place: '武林门码头', tag: '人文', tagClass: 'blue', desc: '耗时可控，靠近返程动线', meta: ['约 1 小时'] },
        { time: '16:30', title: '返程 · G7374', place: '杭州东站', tag: '交通', tagClass: 'blue', desc: '预留 1 小时进站时间', meta: ['日历同步'] }
      ]
    }
  ],

  alerts: [
    {
      id: 'a1', level: 'high', icon: 'rain', title: '12/06 降雨预警',
      sub: '公开天气 API（标注模拟） · 降雨概率 80%',
      impactText: '影响 2 项户外安排：环湖骑行、龙井村品茶',
      impacts: ['14:00 环湖骑行', '17:00 龙井村'],
      cause: '连续降雨导致路面湿滑、骑行体验下降',
      alternatives: [
        {
          id: 'a1-o1', title: '方案 A · 中国茶叶博物馆 + 室内茶席',
          desc: '保留「品茶」偏好，全程室内可逛；距原路线 15 分钟车程。',
          score: 92, tags: ['雨天友好', '匹配偏好', '转场短'], recommended: true
        },
        {
          id: 'a1-o2', title: '方案 B · 杭州博物馆 + 河坊街室内街区',
          desc: '人文线索更强，但与原「品茶」偏好关联较弱。',
          score: 78, tags: ['雨天友好', '人文', '转场适中'], recommended: false
        }
      ],
      result: '14:00 中国茶叶博物馆 · 17:00 室内茶席（已替换）'
    },
    {
      id: 'a2', level: 'mid', icon: 'info', title: '12/07 浙江省博物馆闭馆',
      sub: '收藏信息 + 场馆公告（预制演示） · 每周一闭馆',
      impactText: '影响 1 项：09:30 之江馆参观',
      impacts: ['09:30 浙博之江馆'],
      cause: '用户收藏内容中明确标注「周一闭馆」，与行程日期冲突',
      alternatives: [
        {
          id: 'a2-o1', title: '方案 A · 南宋德寿宫遗址博物馆',
          desc: '同属人文历史类，正常开放；需提前预约，距午餐点 10 分钟。',
          score: 90, tags: ['正常开放', '匹配偏好', '需预约'], recommended: true
        },
        {
          id: 'a2-o2', title: '方案 B · 中国丝绸博物馆',
          desc: '距离更近、无需长途转场，但展陈主题与原生偏好略有偏差。',
          score: 83, tags: ['距离近', '无需预约', '人文'], recommended: false
        }
      ],
      result: '09:30 南宋德寿宫遗址博物馆（已替换）'
    }
  ],

  syncMembers: [
    { name: '小林', initial: '林', cls: 'av-2', state: '已同步 · 已读' },
    { name: '阿哲', initial: '哲', cls: 'av-3', state: '已同步 · 未读' }
  ],

  sensitiveOps: [
    { icon: 'image', title: '读取相册图片', desc: '需你主动授权并逐张选择，不扫描整本相册' },
    { icon: 'ticket', title: '高铁改签 / 退订', desc: '涉及支付与手续费，由你本人在购票 App 完成' },
    { icon: 'chat', title: '通知同行人改集合点', desc: '发送消息需你本人确认后手动发出' },
    { icon: 'calendar', title: '修改共享日历', desc: '行程同步到日历后，由你本人确认变更' }
  ],

  layers: [
    {
      num: '01', tag: '数据接入与授权', tagClass: 'green',
      title: '第一层 · 把知情权交还用户',
      desc: '只接收用户逐条主动分享的内容 + 公开 API / 系统授权数据。',
      entries: [
        { icon: 'chat', title: '主动分享录入', desc: '聊天 · 截图 · 收藏 · 票务逐条进入；图片需主动授权选取' },
        { icon: 'cloud', title: '天气 / 日历', desc: '公开 API 与系统权限获取，界面标注数据来源' },
        { icon: 'lock', title: '明确的边界', desc: '不静默扫描相册与私有数据，授权与来源随时可撤销' }
      ]
    },
    {
      num: '02', tag: 'AI 理解核心', tagClass: 'violet',
      title: '第二层 · 从灵感到可执行数据',
      desc: 'VLM 多模态理解抽取要素，结构化为行程数据。',
      entries: [
        { icon: 'image', title: 'VLM 多模态理解', desc: '从截图与文字中识别时间、地点、人数、偏好' },
        { icon: 'wand', title: '结构化抽取', desc: '输出可执行的 JSON Schema，字段逐项带置信度' },
        { icon: 'shield', title: '约束输出', desc: '结果可核查、可修正，用户可直接编辑字段' }
      ]
    },
    {
      num: '03', tag: '功能板块', tagClass: 'orange',
      title: '第三层 · 三个可执行功能',
      desc: '让计划真正落地，并在变化发生时快速调整。',
      entries: [
        { icon: 'route', title: '行程生成', desc: '把地图路线、天气、日历落位为可执行方案' },
        { icon: 'bell', title: '变化提醒', desc: '延误 / 天气 / 闭馆的影响分析与替代方案' },
        { icon: 'check', title: '用户确认', desc: '确认后同步同行人；支付、退订、发消息由本人执行' }
      ]
    }
  ],

  loopSteps: [
    { name: '理解需求', desc: '主动分享 → VLM 抽取' },
    { name: '提供方案', desc: '生成行程 + 替代方案' },
    { name: '用户行动', desc: '确认 / 编辑 / 本人执行' },
    { name: '反馈调整', desc: '同步同行人 → 回流优化' }
  ],

  techRoutes: [
    {
      index: '01', title: '高保真原型', sub: '交互层 · 本原型即完整呈现',
      items: [
        '核心页面与跳转：首页总览 → 今日计划 → 灵感归集',
        '完整流程：灵感归集 → 多人偏好 → AI 方案生成',
        '共享行程 → 变更调整 → 用户确认 → 反馈闭环',
        '本作品为可点击运行的 Web 高保真原型，替代静态设计稿'
      ]
    },
    {
      index: '02', title: '在线大模型实测', sub: 'AI 能力层 · 三类 Prompt 真实跑通',
      items: [
        '灵感抽取：非结构化分享 → 结构化要素 JSON',
        '行程生成：要素 + 约束 → 分日可执行方案',
        '变更重排：变化事件 + 原行程 → 影响分析与替代方案',
        '原型中标注 "AI 实测" 的模块对应真实跑通链路'
      ]
    },
    {
      index: '03', title: '预制数据演示', sub: '数据层 · 稳定可复现',
      items: [
        '预制解析结果、两套行程与变更方案的 JSON / 卡片数据',
        '地图、天气、日历以标注来源的模拟数据呈现',
        '两种数据边界在界面中逐项标注，不混淆真实与演示',
        '断网环境下仍可完整演示闭环流程'
      ]
    }
  ],

  prompts: [
    {
      title: 'Prompt 1 · 灵感抽取',
      body: '输入：<code>聊天/截图/收藏/票务</code> 原文 → 输出：含 <code>time / place / people / preference / constraint</code> 字段的 JSON，每个字段附置信度与来源引用。'
    },
    {
      title: 'Prompt 2 · 行程生成',
      body: '输入：结构化要素 + <code>天气 / 日历 / 地图距离</code> 约束 → 输出：按日分段的行程卡片，标注每项的匹配偏好与可执行信息（费用、转场、预约）。'
    },
    {
      title: 'Prompt 3 · 变更重排',
      body: '输入：<code>变更事件</code>（延误 / 降雨 / 闭馆）+ 原行程 → 输出：受影响项清单、影响原因、2 套替代方案与评分，敏感操作明确标记 "由用户本人执行"。'
    }
  ],

  sourceTable: [
    { item: '灵感素材（聊天/截图/收藏/票务）', source: '用户逐条主动分享', type: '预制演示数据', real: false },
    { item: 'VLM 抽取结果', source: '在线大模型实测链路', type: 'AI 真实跑通', real: true },
    { item: '行程方案 A / B', source: '预制 JSON + AI 生成示范', type: '预制演示数据', real: false },
    { item: '天气数据', source: '公开天气 API', type: '演示标注 · 模拟', real: true },
    { item: '首页实时天气', source: 'Open-Meteo 公开 API', type: '实时 API · 离线回退', real: true },
    { item: '首页实时定位', source: '浏览器 Geolocation 授权', type: '用户授权 · 可随时停止', real: true },
    { item: '手动地点解析', source: 'Open-Meteo 地理编码 API', type: '实时 API · 内置城市回退', real: true },
    { item: '天气预警提示', source: '实时预报按阈值推导', type: '规则生成 · 非官方预警', real: true },
    { item: '日历事件', source: '系统日历权限', type: '演示标注 · 示意', real: false },
    { item: '地图路线', source: '地图服务', type: '真实 API 截图 / 标注模拟', real: true }
  ],

  feedbackSamples: ['雨天方案很合适，茶席保留了我们想喝茶的习惯', '德寿宫需要预约，希望提醒提前一天', '第二天晚上的晚餐时间可以再早一点']
};

/* ============================================================
   第二套行程：成都 · 2天1晚（用于验证行程切换）
   ============================================================ */
const DATA_CD = JSON.parse(JSON.stringify(DATA_HZ));
DATA_CD.meta = {
  tripName: '成都 · 2天1晚',
  dateRange: '2026.12.19 — 12.20',
  demoDate: '2026-12-19',
  members: ['我', '小林'],
  city: '成都'
};
DATA_CD.inspirations = [
  { id: 'cd-1', type: 'chat', typeName: '聊天分享', text: '「成都火锅要吃，但别点特辣，微辣就行」', from: '小林 · 微信群', time: '12/02 10:12', status: '已解析', source: '用户主动分享' },
  { id: 'cd-2', type: 'bookmark', typeName: '收藏分享', text: '成都大熊猫繁育研究基地：7:30 开园，建议早到避峰，需提前预约', from: '我 · 浏览器收藏', time: '12/02 10:40', status: '已解析', source: '用户主动分享' },
  { id: 'cd-3', type: 'ticket', typeName: '票务分享', text: '高铁 G1983 上海虹桥 → 成都东，12/19 10:20 到站，2 人同行', from: '我 · 订单截图', time: '11/30 19:05', status: '已解析', source: '用户主动分享' }
];
DATA_CD.extracted = [
  { key: '时间', value: '2026-12-19 ~ 2026-12-20', conf: 0.98, from: '票务', editable: true },
  { key: '地点', value: '成都（熊猫基地 · 宽窄巷子）', conf: 0.94, from: '收藏', editable: true },
  { key: '人数', value: '2 人同行', conf: 0.99, from: '票务', editable: true },
  { key: '偏好', value: '火锅微辣 · 大熊猫 · 慢节奏', conf: 0.88, from: '聊天 / 收藏', editable: true },
  { key: '约束', value: '早到避峰 · 需预约', conf: 0.91, from: '收藏', editable: true },
  { key: '交通', value: 'G1983 到站 10:20 · G1984 返程', conf: 0.95, from: '票务', editable: true }
];
DATA_CD.preferences = ['火锅微辣', '大熊猫', '慢节奏', '2人同行'];
DATA_CD.weather = {
  '2026-12-19': { icon: 'cloud', label: '多云', temp: '9 ~ 16°C', tip: '适合户外排队入园，早晚偏凉', source: '公开天气 API（演示标注·模拟）' },
  '2026-12-20': { icon: 'cloud', label: '阴', temp: '8 ~ 14°C', tip: '无降雨，适合市区慢逛', source: '公开天气 API（演示标注·模拟）' }
};
DATA_CD.calendarEvents = [
  { time: '10:20', title: 'G1983 到站', source: '系统日历 · 已授权（示意）' },
  { time: '15:40', title: 'G1984 返程', source: '系统日历 · 已授权（示意）' }
];
DATA_CD.days = [
  {
    id: 'cd1', date: '2026-12-19', label: 'Day 1', weekday: '周六', weather: 'cloud', weatherText: '多云 9~16°C',
    items: [
      { time: '10:20', title: '抵达成都东站', place: '成都东站', tag: '交通', tagClass: 'blue', desc: 'G1983 到站，2 人集合', meta: ['票务分享', '日历同步'] },
      { time: '11:30', title: '酒店寄存行李', place: '春熙路商圈', tag: '住宿', tagClass: 'gray', desc: '近距离寄存，下午入住', meta: ['地铁 2 号线'] },
      { time: '13:00', title: '午餐 · 微辣火锅', place: '春熙路', tag: '偏好', tagClass: 'green', desc: '按小林分享选择微辣锅底', meta: ['人均 ¥110', '已取号'] },
      { time: '15:00', title: '宽窄巷子', place: '宽窄巷子', tag: '慢逛', tagClass: 'violet', desc: '保留弹性时间，不赶景点', meta: ['步行可达'] },
      { time: '17:30', title: '人民公园喝茶', place: '鹤鸣茶社', tag: '慢节奏', tagClass: 'amber', desc: '体验本地盖碗茶', meta: ['人均 ¥30'] }
    ]
  },
  {
    id: 'cd2', date: '2026-12-20', label: 'Day 2', weekday: '周日', weather: 'cloud', weatherText: '阴 8~14°C',
    items: [
      { time: '08:30', title: '大熊猫繁育研究基地', place: '熊猫大道', tag: '灵感', tagClass: 'violet', desc: '按收藏攻略早到避峰', meta: ['需预约', '门票 ¥55'] },
      { time: '12:00', title: '午餐 · 担担面', place: '文殊院附近', tag: '餐饮', tagClass: 'green', desc: '轻量午餐，靠近返程动线', meta: ['人均 ¥35'] },
      { time: '14:00', title: '前往成都东站', place: '地铁 1 号线', tag: '交通', tagClass: 'blue', desc: '预留 1 小时进站时间', meta: ['约 35 分钟'] },
      { time: '15:40', title: '返程 · G1984', place: '成都东站', tag: '交通', tagClass: 'blue', desc: '2 人同行返程', meta: ['日历同步'] }
    ]
  }
];
DATA_CD.alerts = [
  {
    id: 'a1', level: 'mid', icon: 'info', title: '12/19 熊猫基地预约名额紧张',
    sub: '收藏信息 + 场馆公告（预制演示） · 需提前预约',
    impactText: '影响 1 项：Day 2 熊猫基地参观',
    impacts: ['08:30 熊猫基地'],
    cause: '周末入园名额紧张，原定现场购票不可行',
    alternatives: [
      { id: 'a1-o1', title: '方案 A · 提前预约熊猫基地', desc: '保留核心偏好，按原计划早到避峰；需今晚完成预约。', score: 94, tags: ['匹配偏好', '需预约', '早到避峰'], recommended: true },
      { id: 'a1-o2', title: '方案 B · 成都动物园 + 文殊院', desc: '无需抢预约，时间更灵活，但熊猫观赏体验略弱。', score: 76, tags: ['无需预约', '转场短'], recommended: false }
    ],
    result: '08:30 熊猫基地（已提前预约）'
  }
];
DATA_CD.syncMembers = [
  { name: '小林', initial: '林', cls: 'av-2', state: '已同步 · 已读' }
];

const ALL_TRIPS = [
  { id: 'hz', name: '杭州 · 3天2晚', dates: '2026.12.05 — 12.07', status: '进行中', members: 3 },
  { id: 'cd', name: '成都 · 2天1晚', dates: '2026.12.19 — 12.20', status: '筹备中', members: 2 }
];

// 历史计划记录：已完成行程的归档（预制演示，原型内可展开查看与删除）
const HISTORY_PLANS = [
  {
    id: 'h1', name: '苏州 · 2天1晚', dates: '2026.11.14 — 11.15', city: '苏州',
    days: 2, members: ['我', '小林'], status: '已完成',
    summary: '园林与评弹主题周末，按收藏攻略提前预约拙政园，雨天把户外段改成室内评弹馆。',
    highlights: ['拙政园早场预约', '平江路评弹', '苏帮菜晚餐'],
    changes: 1, inspirations: 6,
    feedback: '提前看天气再定户外段，下次继续沿用。'
  },
  {
    id: 'h2', name: '厦门 · 3天2晚', dates: '2026.10.02 — 10.04', city: '厦门',
    days: 3, members: ['我', '阿哲', '小林'], status: '已完成',
    summary: '鼓浪屿加环岛路骑行，节假日用错峰方案避开人流，船票与出海项目提前锁定。',
    highlights: ['鼓浪屿早班船', '环岛路骑行', '沙茶面'],
    changes: 2, inspirations: 9,
    feedback: '节假日务必提前购票，早班船体验明显更好。'
  },
  {
    id: 'h3', name: '南京 · 1日快闪', dates: '2026.09.21', city: '南京',
    days: 1, members: ['我'], status: '已完成',
    summary: '出差间隙的一日游，用历史偏好直接生成轻量行程，只保留博物馆与老门东两段。',
    highlights: ['南京博物院', '老门东小吃'],
    changes: 0, inspirations: 3,
    feedback: '单人短途适合轻量方案，不要排满时间轴。'
  }
];

/* ============================================================
   新用户空旅程
   —— 不含任何预制素材、计划、归档，用于「全新用户」首次进入
   ============================================================ */
const WEEKDAY_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function isoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// 生成一段空白旅程：有日期骨架，但没有安排、灵感、提醒
function makeEmptyTrip(opts) {
  const o = opts || {};
  const start = o.startDate ? new Date(o.startDate + 'T00:00:00') : new Date();
  const count = Math.max(1, Math.min(14, parseInt(o.dayCount, 10) || 3));
  const members = (Array.isArray(o.members) && o.members.length) ? o.members : ['我'];
  const days = [];
  const weather = {};
  for (let i = 0; i < count; i++) {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    const iso = isoDate(d);
    days.push({
      id: 'd' + (i + 1), date: iso, label: 'Day ' + (i + 1), weekday: WEEKDAY_CN[d.getDay()],
      weather: 'cloud', weatherText: '待同步', items: []
    });
    weather[iso] = { icon: 'cloud', label: '待同步', temp: '-- ~ --', tip: '添加地点后按实时定位自动同步天气', source: '待获取' };
  }
  return {
    meta: {
      tripName: o.name || '我的第一段旅程',
      dateRange: `${days[0].date} — ${days[days.length - 1].date}`,
      demoDate: days[0].date,
      members,
      city: o.city || '待填写'
    },
    inspirations: [],
    extracted: [],
    preferences: [],
    weather,
    calendarEvents: [],
    days,
    alerts: [],
    syncMembers: members.map((m, i) => ({ name: m, initial: m[0], cls: 'av-' + ((i % 3) + 1), state: i === 0 ? '我 · 发起人' : '已加入共享' })),
    sensitiveOps: [],
    // 说明性内容与具体行程无关，直接复用
    layers: DATA_HZ.layers,
    loopSteps: DATA_HZ.loopSteps,
    techRoutes: DATA_HZ.techRoutes,
    prompts: DATA_HZ.prompts,
    sourceTable: DATA_HZ.sourceTable,
    feedbackSamples: []
  };
}

const DATA_EMPTY = makeEmptyTrip();

// 当前行程数据集，切换行程时由 app.js 重新赋值

module.exports = { DATA_HZ, DATA_CD, ALL_TRIPS, HISTORY_PLANS, makeEmptyTrip, WEEKDAY_CN };
