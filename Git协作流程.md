# 同行旅行助手 · Git 协作流程

> 目标：队友各自用 AI 完成功能，通过 Git 分支提交，负责人合并后统一发布。
> 仓库地址：`https://github.com/seven-2008/TONGxing.git`
> 版本：v1.1 ｜ 更新：2026-12-08 ｜ 维护：项目负责人

---

## 一、当前状态与开发落点

- 本地 Git 仓库与 GitHub 远程仓库 `seven-2008/TONGxing` 已打通，`main` 跟踪 `origin/main`，工作区干净。
- 远程 `main` 最新提交 `0f42b37`，共 **85 个文件**，与本地逐字节一致。
- `.gitignore` 已排除：`node_modules/`、`.workbuddy/`、`*.genie`、系统临时文件——队友无需提交这些。

### 后续开发放哪里（结论）

**全部放在本项目里**：本地工作副本固定为 `D:/OneDrive/Desktop/大赛软件`，代码通过唯一远程仓库 `seven-2008/TONGxing` 同步。不另建目录、不另开仓库、不在云端资料库放源码副本。

- **技术约束**：线上部署依赖现有文件路径，目录不可移动；角色分工靠文档映射实现，不物理搬移运行文件。
- **协作约束**：`main` 已是唯一基准，另起仓库会产生分叉，队友拉取不到彼此的改动。
- **文档边界**：云端资料库只放说明类文档（README / CHANGELOG / 分工说明 / 验证步骤），不放源码，避免两份代码不同步。
- **云端资源边界**：云表、RLS 与 SECURITY DEFINER 函数不是文件，变更须以 `.sql` 交付并在 `CHANGELOG.md` 登记（见第六节对照表）。

---

## 二、负责人：仓库已就绪（仅剩邀请队友）

1. 仓库已由负责人网页建好并完成推送（`git remote add origin` + `git push -u origin main` 已执行，初始提交已合并）。
2. **待办**：在 GitHub 仓库 Settings → Collaborators 邀请队友账号（需队友的 GitHub 用户名），队友才能推送分支。
3. **本机环境注意**：系统代理 `127.0.0.1:49552` 对 github.com 返回 502。若 `git pull` / `git push` 报 `CONNECT tunnel failed`，清除代理后重试：
   ```
   env -u HTTP_PROXY -u HTTPS_PROXY -u http_proxy -u https_proxy git push origin main
   ```

---

## 三、队友：克隆并提交 AI 产物（每次交付）

### 第 1 步：克隆仓库（首次）

```
git clone https://github.com/seven-2008/TONGxing.git
cd TONGxing
```

### 第 2 步：建自己的分支（每次新功能）

按角色命名分支，避免冲突：

```
git checkout -b feature/前端-行程卡片
git checkout -b feature/后端-登录优化
git checkout -b feature/数据库-好友索引
git checkout -b test/真机验证补充
```

### 第 3 步：放入 AI 产物并提交

1. 用 AI 完成功能后，把生成的文件按分工放进对应目录（见文末对照表）。
2. 提交前自检：
   - 只改自己负责的文件，不碰 `README.md`/`CHANGELOG.md`/`sw.js`/`manifest.json`；
   - JS 用 `node --check 文件名` 验证语法；
   - 代码带清晰注释。
3. 提交：
   ```
   git add 你改的文件
   git commit -m "feat: 简短说明你做了什么"
   git push -u origin 你的分支名
   ```

### 第 4 步：发起合并请求

在 GitHub 网页点 **Compare & pull request** → 填写改了什么、验证方式 → 提交，等负责人合并。

---

## 四、负责人：合并与发布

- [ ] 收到 PR 后，本地拉取该分支验证（跑语法检查、本地预览）。
- [ ] 确认无冲突、无破坏现有功能后，合并进 `main`。
- [ ] 在 `CHANGELOG.md` 追加一条记录（日期、改了什么、哪位队友、验证方式）。
- [ ] 统一发布到线上（网页版）或登记小程序版本。

---

## 五、常用命令速查

| 场景 | 命令 |
|---|---|
| 拉取最新代码 | `git pull` |
| 查看状态 | `git status` |
| 建分支 | `git checkout -b 分支名` |
| 切分支 | `git checkout 分支名` |
| 提交 | `git add .` 然后 `git commit -m "说明"` |
| 推送 | `git push` |
| 撤销未提交的改动 | `git checkout -- 文件名` |

---

## 六、角色 → 目录对照表

| 角色 | 负责文件 |
|---|---|
| 前端 | `index.html`、`login.html`、`css/`、`js/app.js`、`js/data.js`、`js/pwa.js`、`miniprogram/pages/**`、`*.wxss`、`app.json` |
| 后端 | `js/auth.js`、`js/cloud.js`、`miniprogram/utils/**`、`app.js`（会话部分） |
| 数据库 | 云数据库表与函数，交付 `.sql` 文档，负责人执行 |
| 测试 | `真机验证步骤.md`、校验脚本、测试用例文档 |
| 负责人专用 | `README.md`、`CHANGELOG.md`、`sw.js`、`manifest.json`、线上发布 |

> 详细分工见 `docs/01~05`。源码以 Git 仓库 `main` 分支为准；`node_modules` 不入库，用 `npm install` 重新生成。
