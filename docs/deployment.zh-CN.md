# 部署指南 — v0.4.0

[English](deployment.md) · [v0.4.0 Release](https://github.com/keepraw/Keepraw-Fly/releases/tag/v0.4.0)

- 部署网站：[Fork Pages](#github-pages无需编译)或[下载静态文件](#静态文件下载)。只支持当前正式发行版。
- 校验与排障：[校验发行来源证明](#校验发行来源证明)、[常见问题](#常见问题)。
- 开发者和官方维护者：[源码构建与发布](#开发者与官方发布)。官方站点运维见仓库根目录的 [DEPLOY.md](https://github.com/keepraw/Keepraw-Fly/blob/main/DEPLOY.md)。

## 在线使用

打开 **<https://fly.keepraw.com>** 即可使用，无需安装。这是**开发者提供的 Demo**；可选择演示模式查看虚构航班，或创建自己的档案。

所有航班记录保存在当前浏览器的 **IndexedDB** 中。没有服务器账号，也没有自动云同步。不同域名、浏览器和设备的数据相互独立。请定期在**设置 → 数据与备份**导出 JSON，并在**迁移或升级前**导出，在目标站点导入。部署静态新版本不会主动清除航班档案。

公开实例请使用 HTTPS。浏览器存储与持久存储权限受浏览器策略及安全上下文影响。`http://localhost` 可用于本地测试，不建议通过公网明文 HTTP 部署。

## GitHub Pages：无需编译

1. Fork [keepraw/Keepraw-Fly](https://github.com/keepraw/Keepraw-Fly)。
2. 打开 Fork 的 **Actions**；如出现提示，点击 **I understand my workflows, go ahead and enable them** 启用工作流。
3. 在 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。如果限制了部署分支，还需在 `github-pages` environment 中允许默认分支。
4. 打开 **Actions → Deploy official release to Fork Pages → Run workflow**，选择默认分支，将可选的 `version` 留空，或明确填入当前官方正式版的 tag。普通项目站点的 `custom_domain` 留空。
5. 成功后，打开 `github-pages` 部署中显示的地址，即你的 GitHub 用户名加 `.github.io/Keepraw-Fly/`。保留末尾斜杠。

工作流每次手动运行都从官方 `/releases/latest` 读取当前正式版。显式输入的 tag 必须与返回值相同，否则在下载前拒绝。只支持由 `keepraw` 发布的当前正式版。工作流校验预构建 tar.gz、校验清单与文件来源证明，解包后核对内部清单和元数据，再部署。它不编译 Fork 源码、不运行 E2E，也不自动升级。升级时再次手动运行此工作流。

**这种模式不会运行 Fork 修改的源码**，始终部署官方发行版。需要修改应用的开发者可按下方开发章节构建 Fork，在自己维护的工作流中上传 `apps/web/dist/`。源码构建需要在 Fork 中主动恢复验证，不会影响官方 CI。

自定义域名需先配置 DNS，在 **Settings → Pages → Custom domain** 设置域名并启用 **Enforce HTTPS**，再将相同主机名填入工作流 `custom_domain`；不要填写协议或路径。不会继承官方 `CNAME`。Vite 相对资源路径和 Hash 路由支持项目子目录及域名根路径，无需 rewrite。官方 `fly.keepraw.com` 设置保持不变。Fork 工作流拒绝在官方仓库执行，官方 main 部署仍需通过完整 CI。

## 静态文件下载

[v0.4.0 Release](https://github.com/keepraw/Keepraw-Fly/releases/tag/v0.4.0) 提供 `keepraw-fly-v0.4.0.zip` 和 `keepraw-fly-v0.4.0.tar.gz`。静态发行附件还包括 `SHA256SUMS`、`provenance.json`、`attestation.sigstore.json`、`RELEASE_NOTES.md`、`deployment.md` 和 `deployment.zh-CN.md`。v0.4.0 是最后一个带 Docker 镜像和安装器的版本，之后不再提供。

自托管只支持将预构建的静态文件放到任意 HTTPS 静态托管服务。只从[当前正式版](https://github.com/keepraw/Keepraw-Fly/releases/latest)下载所需压缩包和校验文件；如 tag 已变化，使用该次发行的文件名。按下一节校验后解包，在含 `index.html` 的目录运行 `sha256sum -c FILES.sha256`，再将整个目录发布到站点根目录或项目子路径。无须构建或后端。`release.json` 标识版本和提交。迁移前先在原浏览器导出档案；换域名后原档案不会自动出现。

### 校验发行来源证明

从官方当前 Release 的 **tag** 核实源提交完整 SHA（带注释的 tag 取其指向的提交），并确认它等于 `provenance.json` 的 `revision`。文件校验和只能发现下载损坏，不能独立证明发布者身份。使用 [GitHub CLI](https://cli.github.com) 2.102.0 或更高版本，在下载目录将 `archive` 设为所选 ZIP 或 tar.gz 文件名，`commit` 设为已核实的完整 SHA，执行：

```bash
gh attestation verify "$archive" --bundle attestation.sigstore.json \
  --repo keepraw/Keepraw-Fly \
  --cert-identity https://github.com/keepraw/Keepraw-Fly/.github/workflows/release.yml@refs/heads/main \
  --source-ref refs/heads/main --source-digest "$commit" --deny-self-hosted-runners
```

用同一签发身份、来源和 bundle 分别验证 `SHA256SUMS` 及 `provenance.json`（把命令中的 `"$archive"` 换成对应文件）。对照已验证的 `SHA256SUMS` 中该压缩包的唯一记录与 `sha256sum "$archive"` 输出；任何缺项、不一致或验签失败都应停止，不要解包。

## 常见问题

- **Pages 工作流不可见或站点 404：** 在 Fork 启用 Actions，选择 GitHub Actions 作为 Pages 源。检查部署作业并打开其给出的地址，保留项目路径末尾斜杠。
- **版本或文件校验失败：** 只可部署当前正式版。确认下载的是同一官方 Release 的文件、CLI 版本受支持；不要跳过签名、文件清单或 TLS 校验。
- **换地址后看不到档案：** 协议、域名和端口共同决定来源。用原浏览器打开原地址，导出 JSON 后在新站点导入。同一来源下的路径不隔离存储。
- **资源加载失败：** 检查项目子路径、末尾斜杠及浏览器网络面板。中文字体依赖固定 CDN，请求失败时回退系统字体。

## 开发者与官方发布

仅开发者需要 Node.js **24 LTS**（`^24.0.0`）和 pnpm **10.14.0**，与官方 CI 一致。在仓库中运行 `nvm use` 选择版本；安装时会拒绝不受支持的 Node.js 版本：

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm preview
```

打开 <http://127.0.0.1:4173>。静态产物位于 `apps/web/dist/`；不支持以文件方式直接打开 `index.html`。Hash 路由无需 rewrite 或后端。参见[测试说明](testing.md)。

官方 [CI](../.github/workflows/ci.yml) 保留文档、格式、CSS、类型、单元、构建、六分片完整 Chromium，以及 Firefox/WebKit smoke 检查。`verify` 要求所有验证成功，失败、取消或跳过均阻止官方部署。仅成功的 main push 部署**同一次运行**产生的 Pages 产物。Fork 专用流程不能部署官方站点。

### 仅限官方维护者

以下流程用于发布尚未发布的新版本，不是部署当前发行版的操作。

1. 在发行 PR 中同步应用版本、文档和发行说明，用 `bash scripts/release-version.sh` 核对 tag。正常合并至官方 `main`；等待完整 CI（含 Pages 部署）成功，记录该次运行 ID 与提交 SHA。CI 留下同一构建的 `release-candidate`。
2. 确认同名 tag 和 Release 均不存在，再在该 SHA 创建并推送新的轻量 tag；不要移动现有 tag。
3. 趁 `main` 仍在这个提交，在 Actions 的 `release.yml` 工作流选 `main` 并填 `ci_run_id`。`attest` 作业核对正式 CI 来源、tag、工作流提交及候选附件，补充 `ci_run_id`/`release_run_id` 并更新校验清单，签发、验证和保存最终静态附件，不再重新构建应用。若 `main` 已前进或验证失败，应停止。
4. 使用以 **keepraw** 登录的 GitHub CLI 运行 `bash scripts/publish-release.sh CI_RUN_ID RELEASE_RUN_ID`（替换为真实运行 ID）。脚本核对来源及附件，在草稿流程中核对实际作者、上传并下载附件复核。保持草稿供审查；确认发布时使用 `--publish`。身份或校验不符，不发布。
5. 若所有者能建草稿、不能传附件，可对同一提交的空草稿在 `release.yml` 提供 `release_id`、`ci_run_id`、原始 `release_run_id`。此模式仅上传并复核原签发运行的附件，不建 Release、不覆盖、不发布。所有者核对完整草稿后再发布。

应用版本与档案 Schema 版本单独管理；见[格式说明](schema.md)。
