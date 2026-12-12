# AGENTS.md

<!-- prettier-ignore-start -->

<!-- ops:version v1.0.0 -->

<!-- ops:common:start 这一段从 keepraw/ops 的 AGENTS-common.md 原样复制，不要在项目里改 -->
## 通用规则

### 改动范围

- 只改任务涉及的内容，不做无关的重构、改名、文件移动或格式调整。
- 新增框架或依赖、更换构建工具或升级大版本前，说明要改什么、现有方案为什么不够用，并征得用户同意。
- 沿用仓库的目录结构、命名、错误处理和测试方式。
- 只针对实际可能出现的情况添加判断、兜底逻辑或重试。
- 不得删除或跳过已有测试。

### 配置和日志

- 程序只从环境变量读取配置。本地开发使用 `.env`。新增配置项时，在 `.env.example` 中列出变量名并说明用途。
- 仓库、日志和错误信息中不得包含密钥。
- 日志只写入标准输出，不写入文件。

### 测试

改动代码后，执行下方“本项目”中列出的测试命令。报告中只列实际运行过的测试结果，其余测试注明“未运行”。

### 部署

部署遵循 keepraw/ops 的 [`DEPLOY-STANDARD.md`](https://github.com/keepraw/ops/blob/main/DEPLOY-STANDARD.md)。不得自行更改部署架构。现有方案无法满足需求时，暂停并征求用户意见。

- 80 和 443 端口仅供宿主机 Caddy 使用。项目不另设反向代理，不自带证书或 CA。
- 容器端口只绑定 `127.0.0.1`，不得更换 `DEPLOY.md` 中登记的端口号。
- 新项目从 keepraw/ops 的 [`registry.md`](https://github.com/keepraw/ops/blob/main/registry.md#端口登记) 选取下一段空闲端口，并在任务报告中注明范围。
- 项目部署在 `/opt/<项目名>`。在 `compose.yaml` 中设置 `name:`，省略 `container_name`，不创建自定义网络。
- 站点配置从仓库的 `deploy/site.caddy` 复制，或由安装脚本生成。服务器上只保留 `/etc/caddy/sites/<项目名>.caddy` 一份。
- 修改部署时（包括端口、域名、数据位置和备份方式），同步更新 `DEPLOY.md`。端口变更还需提醒用户更新 keepraw/ops 的 `registry.md`。

### 文档

| 文件 | 章节名称和顺序（固定） |
| --- | --- |
| `README.md` | 这是什么、本地运行、测试、配置、部署 |
| `DEPLOY.md` | 基本信息、首次部署、升级、备份、恢复、下线 |

`README.md` 的“部署”一节只写“见 DEPLOY.md”。

文档使用平实的中文，注明具体命令和路径。行为变更时同步更新文档。

### Git

- 每个任务使用一个分支，提交一个 PR。不得直接推送到主分支。
- 提交说明用一句话概括改动。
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
