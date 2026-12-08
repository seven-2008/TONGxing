# 同行旅行助手 · Git 协作流程

> 目标：队友各自用 AI 完成功能，通过 Git 分支提交，负责人合并后统一发布。
> 仓库地址：`https://github.com/seven-2008/tongxing-travel-assistant`（私有）
> 版本：v1.0 ｜ 更新：2026-12-08 ｜ 维护：项目负责人

---

## 一、当前状态

- 本地 Git 仓库**已初始化并完成首次提交**（84 个文件，提交 `ff1b9c4`），分支 `main`。
- 远程仓库待负责人网页创建（见下方说明），创建后即可推送。
- `.gitignore` 已排除：`node_modules/`、`.workbuddy/`、`*.genie`、系统临时文件——队友无需提交这些。

---

## 二、负责人：推送本地代码（建仓后做一次）

1. 在 `github.com` 网页新建**私有空仓库**，名字 `tongxing-travel-assistant`，**三个初始化勾选框都不勾**（不要 README / .gitignore / license）。
2. 建好后，把仓库地址发给助手，由助手执行：
   ```
   git remote add origin <仓库地址>
   git push -u origin main
   ```
3. 在 GitHub 仓库设置 → Collaborators 里邀请队友账号（需队友的 GitHub 用户名）。

---

## 三、队友：克隆并提交 AI 产物（每次交付）

### 第 1 步：克隆仓库（首次）

```
git clone <仓库地址>
cd tongxing-travel-assistant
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
