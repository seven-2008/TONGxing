# 同行旅行助手（Travelling Companion）

> 多人协同开发项目。一个面向旅行的高保真原型 + 微信小程序，覆盖行程规划、今日安排、同行好友协作、AI 理解工作台与作品说明。

**文档版本**：v2.3 ｜ **最后更新**：2026-12-14 ｜ **维护方式**：前端 / 后端 / 数据库 / 测试四角色分工，改动必须登记 `CHANGELOG.md`。

> **v2.0 重大变更（2026-12-13）**：小程序按《“同行”软件设计方案》**大改为纯本地架构**——移除微信登录、云端数据库与好友系统，全部数据仅存本机 `wx.Storage`。产品名「同行旅行助手」不变。核心功能从"行程清单"升级为"可行旅游方案生成"（硬约束过滤 + 7 维加权评分 + 候选方案 + 结果解释），并新增城市分析（天气/报价/时间/路况）、方案对比确认、变化应对红字联动。网页版不受影响，仍是独立的旧架构应用。
>
> **v2.2 / v2.3 增量（2026-12-13 ~ 14）**：在纯本地基础上恢复两项**可选**云端能力——`friend` 云函数（微信云开发真好友）与 `trip` 云函数（**一起规划**：行程码共享候选方案、一人一票投票、创建者统一确定）。
>
> **好友共同编辑增量（2026-12-14）**：好友功能新增 `codoc` 云函数 + `pages/codoc`，好友之间可围绕同一份行程文档**逐条共同编辑**（类腾讯文档的轻量版：条目级 LWW 冲突合并、opId 幂等、墓碑删除、3 秒轮询同步，零外部依赖）。仅改好友功能，其余功能/界面/数据结构/交互保持不变。默认旅行功能仍零后端、数据只存本机；只有主动加好友、创建/加入协同行程或使用共同编辑时才用云端。

**代码仓库**：`https://github.com/seven-2008/TONGxing.git`。`main` 为唯一基准，所有后续开发均在本项目目录内按角色建分支进行，完成后经 PR 合并回 `main`（详见 `Git协作流程.md`）。

---

## 1. 项目组成

| 端 | 入口 | 运行状态 |
|---|---|---|
| 网页版（原型） | `index.html`、`login.html` | 已上线：`https://tongxing-travel-47718.app.workbuddy.host/?sharecode=LG4LQVMF3L` |
| 微信小程序 | `miniprogram/` | 应用卡 `wbapp_RRZOiUBMETpjbrHojU26BA`，当前未发布（试用版） |

> **重要**：网页版与小程序是两套独立应用，数据互不相通。网页版数据存浏览器本地（旧云端架构）；小程序 v2.3 默认纯本地，数据只存本机 `wx.Storage`；好友关系与协同行程仅在用户主动使用时写入微信云开发，不静默上传。

---

## 2. 依赖清单

### 网页版
- **运行时**：现代浏览器（Chrome / Edge / 微信内置浏览器）。
- **构建**：无。纯原生 HTML / CSS / JS，直接打开即可运行。
- **外部库**：
  - `js/qrcode.min.js` — qrcode-generator 1.4.4（二维码兜底）。
  - 云 SDK `@tencent-ai/workbuddy-cloud-sdk`（`js/cloud.js` 引用，线上环境注入）。
- **图标**：`icons/` 下 PNG（PWA 安装图标与二维码）。

### 微信小程序（v2.3 本地为主 + 好友与协同规划云开发）
- **开发工具**：微信开发者工具，或 WorkBuddy 应用卡预览。
- **Node.js**：≥ 16（仅跑冒烟测试时需要）。
- **SDK**：无。不依赖 `@tencent-ai/workbuddy-cloud-sdk`。
- **后端**：核心旅行功能零后端（数据存本机 `wx.Storage`）；**好友、一起规划与共同编辑用微信云开发**（`cloudfunctions/friend` + `cloudfunctions/trip` + `cloudfunctions/codoc` 三个云函数，五个集合，个人主体可开通免费额度）。未开通云环境时这三项提示不可用，其余功能不受影响。
- **内置数据**：城市坐标与参考报价库固化在 `utils/city-profiles.js`。
- **实时定位天气**：首页与城市页进入即请求定位（共用 `utils/weather-api.js`）。首页 hero 下展示「当前位置天气概览」卡片（今日天气摘要 + 实时/缓存/示例徽章 + 来源），城市页展示完整五 tab 城市画像。天气来自 Open-Meteo 公开 API（无需密钥），两页共用 `weatherCache`（断网可回退），并以「实时/缓存/示例」三态徽章如实标注来源。需后台配置 2 个 request 合法域名 `api.open-meteo.com`、`api.bigdatacloud.net`；拒绝授权或失败时自动回退缓存/内置示例（权限被拒为行内提示 +「去设置」，不弹窗），不影响其余功能。

---

## 3. 启动步骤

### 3.1 网页版本地启动

```bash
cd D:/OneDrive/Desktop/大赛软件
# 方式 A：直接双击 index.html（file:// 协议，部分云功能受限制）
# 方式 B：起一个静态服务器（推荐，功能完整）
python -m http.server 8000
# 浏览器访问 http://localhost:8000/?sharecode=LG4LQVMF3L
```

> 提示：`file://` 下微信授权会被拦截并给出提示，这是预期行为；本地开发建议用方式 B 或直接用线上地址。

### 3.2 网页版发布

代码改动后重新部署到线上地址（实际发布操作由项目负责人执行），并确认：
- 资源带版本号，避免 Service Worker 缓存旧文件。
- `sw.js` 的 `VERSION`（当前 `tongxing-v13`）递增。
- 线上校验：`curl` 返回 200 + 版本标记字符串核对。

### 3.3 微信小程序启动与预览

```bash
cd D:/OneDrive/Desktop/大赛软件/miniprogram
npm install                    # 首次或依赖变更时执行
# 在 WorkBuddy 中打开应用卡 wbapp_RRZOiUBMETpjbrHojU26BA 即可预览当前代码
```

发布步骤见 `miniprogram/真机验证步骤.md`：应用卡 → 右上角「分享」→ 试用小程序扫码绑定 → 发布 → 下载小程序码。

> 真机授权登录无法在电脑预览中验证，必须使用手机微信。

---

## 4. 目录结构

```
大赛软件/
├── index.html                 # 网页版首页（入口）
├── login.html                 # 网页版登录页（微信授权 / 密码 / 分享二维码）
├── manifest.json / sw.js      # PWA 配置与 Service Worker
├── css/style.css              # 网页版样式
├── js/                        # 网页版逻辑
│   ├── app.js                 # 视图路由与渲染
│   ├── data.js                # 演示数据（杭州 / 成都）
│   ├── auth.js                # 登录与授权链路
│   ├── cloud.js               # 云端 SDK 封装
│   ├── friends.js             # 同行好友逻辑
│   ├── pwa.js                 # PWA 安装
│   └── qrcode.min.js          # 二维码库
├── icons/                     # PWA 图标与网址二维码
├── miniprogram/               # 微信小程序工程（本地为主 + 好友/协同规划/共同编辑云开发）
│   ├── app.js / app.json      # 入口（本地状态初始化 + 云开发 init）与 11 页注册
│   ├── utils/                 # local-store / extract / city-profiles / plan-engine（纯本地）+ cloud-api（好友）+ trip-api（协同规划）+ codoc-api（共同编辑）+ weather-api（定位与实时天气）
│   ├── cloudfunctions/friend/ # 好友系统云函数（微信云开发，action 分发）
│   ├── cloudfunctions/trip/   # 协同规划云函数（行程码共享、一人一票、创建者确定）
│   ├── cloudfunctions/codoc/  # 共同编辑云函数（轻量 LWW、opId 幂等、墓碑删除）
│   ├── pages/                 # 11 页：登录/首页/方案/城市/好友/共同编辑/更多/灵感/时间轴/归档/说明
│   ├── icons/                 # tabBar 图标
│   └── 真机验证步骤.md         # 发布与真机验收手册
├── docs/                      # 团队协作文档（本目录）
│   ├── 01-前端分工.md
│   ├── 02-后端分工.md
│   ├── 03-数据库分工.md
│   ├── 04-测试分工.md
│   └── 05-代码规范.md
├── CHANGELOG.md               # 改动记录（队员接力必读）
└── .workbuddy/memory/         # AI 协作记忆（每日日志 + 长期约定）
```

---

## 5. 团队协作

分工说明与代码规范位于 `docs/`。所有改动**必须**在 `CHANGELOG.md` 登记，格式见该文件头部说明。

| 角色 | 主要文件 |
|---|---|
| 前端 | `index.html`、`login.html`、`css/`、`js/app.js`、`js/data.js`、小程序 `pages/**` |
| 后端 / 引擎 | 本地引擎 `utils/local-store.js`、`extract.js`、`city-profiles.js`、`plan-engine.js`；云函数 `cloudfunctions/friend`、`cloudfunctions/trip`、`cloudfunctions/codoc` |
| 数据库 | 本机 JSON（local-store）+ 微信云开发 4 集合（`tx_profiles`/`tx_requests`/`tx_friendships`/`tx_trips`，变更见 CHANGELOG） |
| 测试 | `miniprogram/真机验证步骤.md`、静态校验脚本、`plan-engine.js` 本地冒烟测试、trip 云函数内存 mock 测试 |

> 说明：出于线上部署稳定性，物理目录不做搬移；角色以文档映射方式划分。

---

## 6. 云端资料库（团队共同编辑）

说明类文档已迁移至团队空间「同行旅行助手-协作空间」→「项目文档」文件夹，队友可共同编辑。

- **团队空间**：https://www.workbuddy.cn/space/s/q5ayssHcn3Ki3IfQjA20GS
- **项目文档文件夹**：https://www.workbuddy.cn/space/d/AMlCYOf4pHvKUzwhzqZ4tK

| 文档 | 链接 |
|---|---|
| 项目总览（本文） | https://www.workbuddy.cn/space/d/CbYRtwNPnFRvzYP91XlhHy |
| 改动记录 CHANGELOG | https://www.workbuddy.cn/space/d/C4chRGGmlwZlHpAl0fK21J |
| 前端分工 | https://www.workbuddy.cn/space/d/goxWJTBdg1lCig8qcISbrs |
| 后端分工 | https://www.workbuddy.cn/space/d/WButlr7Zs6xrLdN7nwtgFW |
| 数据库分工 | https://www.workbuddy.cn/space/d/1zsId3FYEVFW99S9ySeGPY |
| 测试分工 | https://www.workbuddy.cn/space/d/CTdqzVcQbbDJWUdaiEyaNg |
| 代码规范 | https://www.workbuddy.cn/space/d/JEoccNuFqCRbWqynBuF2I0 |
| 队友协作说明 | https://www.workbuddy.cn/space/d/Mv69T6zVJKmUcvtOqnrDRk |

**队友加入方式**：用管理员分发的"编辑者邀请链接"点开，即以编辑身份加入「项目文档」文件夹，可编辑全部 7 份文档。邀请链接约 7 天有效，请仅发给团队成员。

> 云端为说明文档的协作副本；源码与可运行文件以本地工程目录为准。文档更新后需重新同步云端。
