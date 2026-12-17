# 剪贴板子功能

从文件分享首页点击「剪贴板」，或打开 `/clipboard`。文件分享仍使用原路由、R2 和 `shares` 表。剪贴板复用同一个 Worker 和 D1，新建 `clipboard_entries` 表，不写 R2。文本只能通过令牌访问，不会生成公开分享链接。

## 本地运行

在已有的 FilesSharing 本地配置上，给 `.dev.vars` 增加两枚独立的令牌。不要复用文件分享的 `ADMIN_TOKEN`：

```powershell
node -e "const c=require('node:crypto'); for(const k of ['CLIPBOARD_READ_TOKEN','CLIPBOARD_WRITE_TOKEN']) console.log(k+'='+c.randomBytes(32).toString('hex'))"
```

运行 `npm ci`、`npm run db:migrate:local`、`npm run dev`。Windows 上先复制一段测试文字，再运行：

```powershell
& .\scripts\Sync-Clipboard.ps1 -Server http://127.0.0.1:8787
```

脚本只取当前文本，不后台监听；确认发送后输入上传令牌。网页登录使用查看令牌，可搜索、复制和删除；刷新或锁定后需重输。单条最多 16 KiB（UTF-8），记录只展示最近 7 天；复用现有 30 分钟清理计划删除过期正文。

## 在现有 Cloudflare 资源上发布

1. 核对当前账号和 `wrangler.toml`，不要新建同名 D1 或替换 R2。先 `npm run db:migrate:remote`（新增表，不修改原表）。
2. 按现有流程部署 Worker，再用 `npx wrangler secret put CLIPBOARD_READ_TOKEN` 和 `npx wrangler secret put CLIPBOARD_WRITE_TOKEN` 分别设置两枚生产令牌。未配置时，文件分享照常工作，剪贴板 API 拒绝访问。
3. 先验证旧的上传和分享链接，再用 HTTPS 地址运行脚本并查看历史。不配置覆盖 `no-store` 的缓存规则。若回滚 Worker，可保留新增表，不必删除剪贴板记录。

不要同步敏感正文。D1 存明文，不是端到端加密。清理或手动删除只从当前表移除，不等于历史备份立即删除。令牌输入和测试文字请勿混用。

## 验收

`npm run typecheck`。在**可丢弃的本地实例**中，用导出的三枚本地令牌运行 `node scripts/smoke-clipboard.mjs`，会验证文件与剪贴板两条链路。脚本会创建并撤销一条测试分享、上传并删除一条测试剪贴板记录；不要对生产执行。
