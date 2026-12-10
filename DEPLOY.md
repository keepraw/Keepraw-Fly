# 部署

本文只说明官方站点 [fly.keepraw.com](https://fly.keepraw.com/) 的运维。

## 基本信息

- 托管：GitHub Pages，自定义域名 `fly.keepraw.com`。没有项目自管服务器、本机端口或服务目录。
- 发布：官方仓库 `keepraw/Keepraw-Fly` 的 [CI](https://github.com/keepraw/Keepraw-Fly/actions/workflows/ci.yml) 在推送到 `main` 后检查并构建 `apps/web/dist/`。全部门禁通过后，同一次运行的 `deploy` 作业发布 Pages 产物。PR 不部署。
- 数据：个人航班档案在使用者当前浏览器的 IndexedDB 中，站点不存储档案。应用无服务端密钥；工作流使用 GitHub 提供的令牌和 Pages 部署权限。外部服务是 GitHub Actions、GitHub Pages 及该域名的 DNS。

## 首次部署

1. 在[仓库 Pages 设置](https://github.com/keepraw/Keepraw-Fly/settings/pages)的 **Build and deployment → Source** 选择 **GitHub Actions**。确认 `github-pages` 环境允许 `main` 部署。
2. 验证 `keepraw.com` 域名归属，设置自定义域名 `fly.keepraw.com`，在 DNS 服务商处将该子域名的 CNAME 指向 `keepraw.github.io`。等 Pages 的 DNS 检查通过并签发证书后启用 **Enforce HTTPS**。
3. 通过正常 PR 合并到 `main` 触发 CI。打开该提交的 CI 运行，检查 `verify` 和 `deploy` 均为成功，再打开首页，确认 HTTPS 证书有效且可加载应用。

## 升级

将已审核的 PR 合并到 `main` 后，等待对应提交的整个 CI 运行成功，并核对 `deploy` 的 Pages 地址及首页。无需手动发 Release 或上传其他构建产物。

## 备份

无需备份。官方站点只发布可从源码重建的静态文件，没有服务器端用户数据库。这不替代个人档案备份；使用者应在自己的浏览器中通过**设置 → 数据与备份**导出 JSON。

## 恢复

核对 Pages 的源、域名、DNS、HTTPS 和 `github-pages` 环境，再重新发布当前 `main`。若当前提交对应的推送运行仍可重跑且其产物有效，可在 Actions 重新运行；否则通过正常 PR 修复并合入 `main`，产生新的完整 CI 运行。确认 `verify`、`deploy` 成功并打开官方站点验证。不要用历史 Release、其他运行的产物或旧提交恢复。重新发布网页不会从服务器恢复个人档案。

## 下线

先暂停向 `main` 合并，避免再次自动发布；正式停运时通过审核的 PR 停用该站点的部署作业。在 Pages 设置中取消发布站点。移除自定义域名时同步删除指向 Pages 的 DNS 记录，不留悬空记录。确认公网域名不再解析至该站点，并核对后续 CI 不再部署。站点下线前提醒需要保留档案的使用者先导出 JSON。
