# 同行旅行助手 · Git 协作流程（GitHub 分工 + PR 合并）

> 协作模型：**每个功能一条分支 → 提交 Pull Request → 负责人审核合并 → 统一发布**。
> 这是 GitHub 团队开发的标准做法，冲突可控、责任清晰、全程可追溯，答辩时可直接展示协作链路。
> 仓库地址：`https://github.com/seven-2008/TONGxing.git`
> 版本：v2.0 ｜ 更新：2026-12-17 ｜ 维护：项目负责人

---

## 〇、先理解 GitHub 在协作中的定位

GitHub **不是**腾讯文档那样的"多人实时同屏编辑器"，而是**版本控制 + 协作合并**平台。二者的区别必须厘清：

| 维度 | 实时同屏编辑（腾讯文档） | GitHub 分工 + PR 合并（本项目） |
| --- | --- | --- |
| 编辑方式 | 多人同时改一份文件，光标可见 | 各改各的分支，合并时汇总 |
| 冲突处理 | 自动合并，几乎无冲突 | 分支隔离，冲突在 PR 时解决 |
| 适用对象 | 文档、表格 | 代码、可运行工程 |
| 可追溯性 | 弱（靠历史版本） | 强（每次提交、PR、审核都有记录） |
| 答辩价值 | 一般 | 高（体现工程规范与团队协作能力） |

**结论**：代码协作采用 GitHub 的分工 + PR 合并；需要实时同屏编辑的文档仍用云端协作空间（见《队友协作说明》3.1）。二者互补，不冲突。

---

## 一、当前仓库状态（2026-12-17 核查）

- 远程仓库：`seven-2008/TONGxing`，默认分支 `main`，当前唯一提交 `5540fa3`，**尚未开启分支保护**。
- 本地工作副本：`D:/OneDrive/Desktop/大赛软件`，`main` 跟踪 `origin/main`，工作区干净。
- 已配置协作文件：`.github/PULL_REQUEST_TEMPLATE.md`（PR 模板）、`.github/ISSUE_TEMPLATE/`（议题模板）、`.github/CODEOWNERS`（代码归属）。
- `.gitignore` 已排除：`node_modules/`、`.workbuddy/`、`*.genie`、`*.miora`、`答辩材料/图标候选/`、系统临时文件。

### 唯一权威与目录边界

- **源码唯一权威**：本地 `D:/OneDrive/Desktop/大赛软件`，通过唯一远程仓库同步。不另建目录、不另开仓库。
- **技术约束**：线上部署依赖现有文件路径，目录不可移动；角色分工靠文档映射，不物理搬移运行文件。
- **文档边界**：云端资料库只放说明类文档，不放源码，避免两份代码不同步。
- **云端资源边界**：云表、RLS 与 SECURITY DEFINER 函数不是文件，变更须以 `.sql` 交付并在 `CHANGELOG.md` 登记。

---

## 二、角色分工与文件归属

| 角色 | 负责文件 | 分工说明 |
| --- | --- | --- |
| 前端 | `index.html`、`login.html`、`css/`、`js/app.js`、`js/data.js`、`js/pwa.js`；小程序 `miniprogram/pages/**`、`*.wxss`、`app.json` | `docs/01-前端分工.md` |
| 后端 | `js/auth.js`、`js/cloud.js`、`miniprogram/utils/**`、`app.js`（会话部分） | `docs/02-后端分工.md` |
| 数据库 | 云表与函数，交付 `.sql` 文档，负责人执行 | `docs/03-数据库分工.md` |
| 测试 | `miniprogram/真机验证步骤.md`、校验脚本、测试用例 | `docs/04-测试分工.md` |
| 负责人（ keeper ） | `README.md`、`CHANGELOG.md`、`sw.js`、`manifest.json`、`.github/**`、线上发布、合并 PR | 本文 |

> **铁律**：只改自己负责的文件。改动他人文件须先在协作空间沟通，避免 PR 大面积交叉。

---

## 三、负责人：仓库一次性准备

1. **邀请队友为协作者**：仓库 `Settings → Collaborators → Add people`，输入队友 GitHub 用户名，邀请他们以 **Write** 权限加入。队友需在邮箱或 GitHub 通知中接受邀请，之后才能推送分支。
2. **开启分支保护**（强烈建议，答辩加分项）：`Settings → Branches → Add branch ruleset`，目标 `main`，勾选：
   - Require a pull request before merging（至少 1 个 approval）；
   - Require status checks to pass（如配置了 CI）；
   - Block force pushes 和 deletion。
3. **确认协作文件已就位**：`.github/PULL_REQUEST_TEMPLATE.md`、`.github/ISSUE_TEMPLATE/`、`.github/CODEOWNERS`（见第六节）。
4. **本机代理注意**：若 `git pull` / `git push` 报 `CONNECT tunnel failed`（代理 502），清除代理后重试：
   ```
   env -u HTTP_PROXY -u HTTPS_PROXY -u http_proxy -u https_proxy git push origin main
   ```

---

## 四、队友：日常开发循环（每次功能都走这 6 步）

### 第 1 步：克隆仓库（仅首次）

```
git clone https://github.com/seven-2008/TONGxing.git
cd TONGxing
git config user.name  "你的名字"
git config user.email "你的邮箱"
```

### 第 2 步：同步最新 main（每次开工前）

```
git checkout main
git pull origin main
```

### 第 3 步：建自己的功能分支

按"角色-功能"命名，从最新的 `main` 切出：

```
git checkout -b feature/前端-行程卡片
git checkout -b feature/后端-登录优化
git checkout -b feature/数据库-好友索引
git checkout -b test/真机验证补充
```

### 第 4 步：改代码并自检

1. 用 AI 完成功能后，把文件按分工放进对应目录（见第二节）。
2. 提交前自检：
   - **只改自己负责的文件**，不碰 `README.md`/`CHANGELOG.md`/`sw.js`/`manifest.json`；
   - JS 用 `node --check 文件名` 验证语法；
   - 代码带清晰注释（用途、依赖、关键逻辑）。

### 第 5 步：提交并推送分支

```
git add 你改的文件
git commit -m "feat: 简短说明你做了什么"
git push -u origin 你的分支名
```

> 提交信息规范：`feat:` 新功能、`fix:` 修复、`docs:` 文档、`test:` 测试、`refactor:` 重构。

### 第 6 步：发起 Pull Request

在 GitHub 网页进入仓库 → 顶部 **Pull requests → New pull request**：
- `base` 选 `main`，`compare` 选你的分支；
- 按 PR 模板填写：**改了什么 / 为什么 / 影响范围 / 验证方式 / 关联议题**；
- 提交后等待负责人审核。此时你仍可继续在分支上改进，新提交会自动进入同一个 PR。

---

## 五、负责人：审核与合并

- [ ] 收到 PR 后，本地拉取该分支验证：
  ```
  git fetch origin 分支名
  git checkout -b 分支名 origin/分支名
  node --check 相关JS文件   # 本地预览 / 模拟器验证
  ```
- [ ] 在 PR 中审阅改动，必要时评论要求调整。
- [ ] 确认无冲突、无破坏现有功能后，网页点 **Squash and merge**（压缩为一条干净提交）合并进 `main`。
- [ ] 在 `CHANGELOG.md` 追加一条记录（日期、改了什么、哪位队友、验证方式）。
- [ ] 统一发布到线上（网页版）或登记小程序版本。

---

## 六、协作文件说明（.github/）

| 文件 | 作用 |
| --- | --- |
| `.github/PULL_REQUEST_TEMPLATE.md` | 队友开 PR 时自动填充的模板，统一"改动/原因/影响/验证"四项 |
| `.github/ISSUE_TEMPLATE/功能需求.md` | 提议新功能时填写 |
| `.github/ISSUE_TEMPLATE/问题反馈.md` | 报告缺陷时填写（现象/复现/预期/环境） |
| `.github/CODEOWNERS` | 按目录指定默认审核人，PR 时自动请求对应负责人 review |

> CODEOWNERS 中的用户名为占位示例，负责人应在邀请队友后替换为真实 GitHub 用户名，自动指派才会生效。

---

## 七、冲突处理

- **何时冲突**：两人改了同一文件的同一行，且都 merge 了 main 之后。
- **预防**：严格按分工各改各的文件；每天开工先 `git pull`；功能分支生命周期尽量短。
- **解决**：PR 提示冲突时，在分支上执行：
  ```
  git fetch origin
  git merge origin/main
  # 打开冲突文件，手动解决 <<<<<<< / ======= / >>>>>>> 标记
  git add 冲突文件
  git commit -m "fix: 合并 main 解决冲突"
  git push
  ```
  冲突解决后 PR 会自动更新。

---

## 八、常用命令速查

| 场景 | 命令 |
| --- | --- |
| 拉取最新代码 | `git pull origin main` |
| 查看状态 | `git status` |
| 建分支 | `git checkout -b 分支名` |
| 切分支 | `git checkout 分支名` |
| 提交 | `git add .` 然后 `git commit -m "说明"` |
| 推送分支 | `git push -u origin 分支名` |
| 撤销未提交的改动 | `git checkout -- 文件名` |
| 查看提交历史 | `git log --oneline -10` |

---

## 九、出问题怎么排查

| 现象 | 处理 |
| --- | --- |
| `git push` 报 502 / CONNECT tunnel failed | 用第八节命令清除代理后重试；或走 GitHub 网页端操作 |
| 推送被拒绝（permission denied） | 确认已被负责人加为协作者并接受了邀请 |
| PR 显示大量无关改动 | 检查是否误改了他人文件或提交了 `node_modules`；用 `git status` 核对 |
| PR 有冲突 | 按第七节解决后重新推送 |
| 页面报 `wx:else` / 三元表达式错误 | 检查 WXML：`wx:else` 须有前置 `wx:if`，三元表达式须有 `:else` 分支 |
| 数据疑似丢失 | 数据仅在本机 Storage；用导出/快照备份，或从 Git 恢复源码 |

---

## 十、答辩时可这样描述协作

> "我们采用 GitHub 标准团队协作流程：按前端、后端、数据库、测试四个角色分工，每个功能在独立分支开发，通过 Pull Request 提交，由负责人审核后合并到 main 统一发布。每次改动都有提交记录、PR 说明和 CHANGELOG 登记，责任清晰、全程可追溯。冲突通过分支隔离和合并规范降到最低。"

---

> 源码以 Git 仓库 `main` 分支为准；详细分工见 `docs/01~05`；`node_modules` 不入库，用 `npm install` 重新生成。
