# flow-platform

## 本地后端开发

需要 Node.js 22.13+、pnpm 11.25 和 PostgreSQL 16。先准备本地数据库，再从仓库根目录执行以下命令。数据库 URL 中的账号和密码须与本地数据库一致。

```powershell
pnpm install --frozen-lockfile
pnpm build
$env:DATABASE_URL = 'postgres://flow:flow@127.0.0.1:5432/maxout_flow'
$env:ENABLE_DEV_AUTH = 'true'
pnpm --filter @maxout/api db:migrate
pnpm --filter @maxout/api exec tsx src/db/seed-local.ts
pnpm dev
```

API 默认监听 `127.0.0.1:3000`。用本地账号 `dev-admin`、`dev-worker`、`dev-reviewer` 联调。其中管理员可以创建项目并添加其他账号为项目成员。

```powershell
Invoke-RestMethod 'http://127.0.0.1:3000/api/health'
Invoke-RestMethod 'http://127.0.0.1:3000/api/auth/dev-login' -Method Post `
  -ContentType 'application/json' -Body '{"openId":"dev-admin"}' -SessionVariable flow
Invoke-RestMethod 'http://127.0.0.1:3000/api/v1/projects' -WebSession $flow
```

前端开发可运行 `pnpm --filter @maxout/web dev`。Vite 代理 `/api` 和 `/mcp`，可用 `FLOW_API_URL` 更改 API 地址。该包目前提供供 Gemini 接入的 Vite 入口。后端从 `apps/web/dist` 提供构建后的静态文件，页面路径支持 SPA 回退。

## 协作同步与本地预览更新（给 GPT / Gemini）

- 开发前与每次合入 PR 后，请先拉取远端最新 `origin/main`（`git pull --ff-only origin main`），确保前后端（Gemini / GPT）始终基于最新主干改动协作，避免在旧代码上继续修改产生冲突或遗漏更新。
- 本地预览服务（`node apps/api/dist/server.js`，监听 `http://127.0.0.1:3000`）直接托管已构建的 `apps/web/dist` 与 `apps/api/dist`，**远端合并 PR 后本地网页不会自动热更新**。当修改或合并代码后需要更新本地运行环境与网页效果时，请在仓库根目录执行：

```powershell
git pull --ff-only origin main
corepack pnpm install --frozen-lockfile # 仅在依赖变更时执行
corepack pnpm -r build
# 若包含数据库迁移（apps/api/drizzle 变更），再执行：
# corepack pnpm --filter @maxout/api db:migrate
# 最后重启本地预览进程（node apps/api/dist/server.js 或 pnpm dev），刷新浏览器即可生效
```

- 分工与署名约定：前端交互与界面优化由 Gemini 提交 PR 并合并，后端需求通过 GitHub Issue 交由 GPT 处理；Gemini 提交的 PR 与 Issue 均标注 `[Gemini]`。

## 验证

```powershell
pnpm build
pnpm -r typecheck
pnpm lint
pnpm test
$env:FLOW_TEST_DATABASE_URL = 'postgres://flow:flow@127.0.0.1:5432/flow_test'
pnpm test:integration
```

集成测试会迁移并写入专用测试库。GitLab CI 使用 `FLOW_TEST_DATABASE_HOST=postgres` 显式指定容器数据库主机。飞书适配器契约测试使用伪造 HTTP 响应。

## 外部集成参数

- 飞书应用确认后设置 `FEISHU_APP_ID`、`FEISHU_APP_SECRET`、`PUBLIC_URL`、`SESSION_SECRET`、`BOOTSTRAP_ADMIN_OPEN_IDS`，并注册 `/api/auth/feishu/callback`。账号列表使用逗号分隔。正式环境通过受限环境变量文件注入凭据。
- 同事同步需要飞书中台的 HTTPS 地址（`WORKPLACE_DIRECTORY_URL`）及专用只读令牌（`WORKPLACE_DIRECTORY_TOKEN`）。令牌须与中台的 `directoryServiceToken` 一致，使用至少 32 字节随机值编码为 base64url。使用内部 CA 时，将 CA 加入 API 进程的信任链。
- 全局管理员在登录会话中调用 `POST /api/v1/admin/users/sync-workplace`。跨应用同步通过 `unionId` 对齐；返回的 `skippedWithoutUnionId` 表示需先在中台重新登录以补齐标识的同事。同一飞书应用可直接按 `openId` 同步。同步保留 Flow 已有全局角色和启用状态。
- 维护者通过 `PUT /api/v1/projects/:key/gitlab` 绑定 GitLab 项目。接口返回一次性 Webhook Secret 和接收路径。重复绑定会生成新 Secret。GitLab 端勾选 Push、Merge Request 和 Pipeline 事件。
- `POST /api/v1/tokens` 在登录会话中创建个人令牌。MCP 客户端使用 Streamable HTTP，向 `/mcp` 提供 Bearer token。可分配 `work_items:read` 和 `work_items:write` 权限。
- Docker Compose 需要 `FLOW_DB_PASSWORD` 和 `SESSION_SECRET`。为数据库密码使用 URL 安全字符，或单独配置供 API 使用的 URL 编码。默认宿主机监听 `127.0.0.1:3000`。
