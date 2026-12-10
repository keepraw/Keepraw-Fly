# AGENTS.md

<!-- prettier-ignore-start -->

<!-- ops:common:start 这一段从 keepraw/ops 的 AGENTS-common.md 原样复制，不要在项目里改 -->
## 通用规则

### 改动范围

- 只做任务要求的事。不顺手重构、改名、挪文件、调格式。
- 不经用户同意，不新增框架、不新增依赖、不换构建工具、不升级大版本。确实需要时先问，说明要加什么、为什么现有的不够。
- 沿用本仓库已有的目录结构、命名方式、错误处理方式和测试方式。和你的习惯不同也照仓库的来。
- 不写防御性代码：不为不会发生的情况加判断、兜底、重试。
- 不删除、不跳过已有的测试。

### 配置和日志

- 配置只从环境变量读，本地放在 `.env`。新增一项配置时同时写进 `.env.example` 并加一句说明。
- 密钥不进仓库，不进日志，不进报错信息。
- 日志打到标准输出，不写日志文件。

### 测试

- 改了代码就跑本仓库的测试命令（见下方“本项目”）。
- 只汇报实际跑过的测试。没跑的、跑不了的，直接说没跑。

### 部署

- 部署遵守 keepraw/ops 的 `DEPLOY-STANDARD.md`，要点：
  - 80/443 只归宿主机 Caddy，项目不带反向代理、证书、CA。
  - 容器端口只绑 `127.0.0.1`，端口号用 `DEPLOY.md` 里登记的那个，不许换。新项目从 keepraw/ops 的 `registry.md` 领下一段空闲端口，并在报告里写明领了哪一段。
  - 目录 `/opt/<项目名>`；`compose.yaml` 写 `name:`，不写 `container_name`，不建自定义网络。
  - 站点配置只有一个来源：仓库里的 `deploy/site.caddy`，或者由安装脚本生成，二选一。服务器上只有 `/etc/caddy/sites/<项目名>.caddy` 一份，不留副本。
- 不许自行设计新的部署架构。现有方式解决不了时，停下来问用户。
- 改了部署（端口、域名、数据位置、备份方式）就在同一次任务里更新 `DEPLOY.md`，端口变了时，告诉用户需要更新 keepraw/ops 的 `registry.md`。

### 文档

- `README.md` 的章节和顺序固定：这是什么、本地运行、测试、配置、部署（只写一句“见 DEPLOY.md”）。
- `DEPLOY.md` 的章节和顺序固定：基本信息、首次部署、升级、备份、恢复、下线。
- 文档用平实的话写，写具体的命令和路径。行为变了就在同一次任务里改文档。

### Git

- 一次任务一个分支、一个 PR，不直接推到主分支。
- 提交说明写做了什么，一句话。
<!-- ops:common:end -->

<!-- prettier-ignore-end -->

## 本项目

以下内容优先于上面的通用规则。

### 这是什么

Keepraw Fly 是本地优先的个人航班档案与飞行护照。用户在浏览器里导入、查看和导出档案；官方站点不提供账号或云同步。

### 技术栈

TypeScript、React、Vite、i18next；浏览器存储由 Dexie 访问 IndexedDB。工作区使用 Node.js 24 和 `package.json` 固定的 pnpm；测试使用 Vitest 和 Playwright。

### 目录

- `packages/schema` 定义档案格式；`packages/validator` 校验输入；`packages/core` 保存独立于 UI 的计算和参考数据。
- `apps/web` 是浏览器应用；`e2e/` 和 `e2e-csp/` 验证浏览器行为与生产安全策略。
- `scripts/` 存放检查、打包和发布工具，`.github/workflows/` 执行 CI、Pages 部署和发行签发。
- `docs/` 存放维护文档及历史记录；`examples/` 是用户导入示例；`tests/fixtures/` 和 `e2e/fixtures/` 是固定回归输入。

### 命令

在仓库根目录运行。完整说明见[工程规范](docs/engineering-standards.md)和[测试指南](docs/testing.md)。

- 安装与开发：`nvm use`、`pnpm install --frozen-lockfile`、`pnpm dev`。
- 构建与本地预览：`pnpm build`、`pnpm preview`。
- 文档与格式：`pnpm check:docs`、`pnpm format:check`、`git diff --check`。
- 样式与类型：`pnpm lint:css`、`pnpm check:css-tokens`、`pnpm typecheck`。
- 测试：`pnpm test`；构建后运行 `pnpm check:security-headers`。相关浏览器验证用 `pnpm test:e2e`、`pnpm test:e2e:csp`。

### 不许动的地方

- 不为文档或工具改动更改公共档案格式、导入校验边界、存储适配器或用户行为。
- 不覆盖已批准的参考图、快照、黄金文件或回归夹具；不放宽断言或跳过测试。
- `docs/releases/` 记录已发行版本；不为反映当前行为而改写历史说明，不移动已发布的 tag，不替换已发布的附件。

### 本项目的特殊约定

- 本项目部署在 GitHub Pages。通用规则“部署”中关于 Caddy、端口、`/opt` 目录与 Compose 的条目不适用。官方站点运维见 [DEPLOY.md](DEPLOY.md)。
- 两份 README 沿用本仓库现有章节和顺序，不套用通用 README 结构。
- 所有者提交的作者和提交者均为 `keepraw <49091395+keepraw@users.noreply.github.com>`。提交前用 `git var GIT_AUTHOR_IDENT` 和 `git var GIT_COMMITTER_IDENT` 核对两者；推送后用 GitHub API 核对对应提交的 `author.login`、`committer.login` 均为 `keepraw`。提交说明用英文祈使句，PR 用英文；不直接推送 `main`。
