# FilesSharing: Next.js 前端

`web/` 使用 React 和 Next.js App Router，静态导出到 `web/out`。现有 Worker 用同一域名提供页面和 API；`/s/:token`、D1、R2、cron 和生产 Secrets 不迁移。两条页面路由的 Next.js 内联引导脚本在构建时生成 CSP 哈希；未放开内联脚本。仅页面样式允许内联，以支持组件库的运行时样式。

## 本地

使用 Node.js 22+，依次运行 `npm ci`、`npm run db:migrate:local`、`npm run dev`。按现有文档在仓库根目录设置本地 `.dev.vars`。先启动完整 Worker 再测试，单独的 Next.js 开发服务器不会提供分享 API。改前端后重建静态资源或重启 `npm run dev`。

## 更新生产

先核对现有账号、Worker、同名变量（尤其 `SHARE_BASE_URL`）和两枚剪贴板令牌；本次不需要 D1 迁移或触发器更新。Windows PowerShell 中逐条执行：

```powershell
npm.cmd ci
npm.cmd run build
npx.cmd wrangler versions upload --keep-vars
```

用当次上传返回的版本 ID 替换下方占位符后执行：

```powershell
npx.cmd wrangler versions deploy 新版本ID@100%
```

检查首页、`/clipboard`、旧分享链接和剪贴板写入/读取。浏览器使用同一域名时，原有的本地令牌仍可使用。遇到回归，将流量切回旧 Worker 版本，不删除数据库或记录。

## Liquid Glass UI 与加载策略

`web/components/liquid-glass/` 内的文件来自上游 [MIT 组件源码](https://github.com/bilalgursen/liquid-glass/tree/eb79ea775ff7f099145a2731c4468dc756337fbf/src/components/liquid-glass)，逐字保留；用官方 GlassCard 和 GlassLayer。玻璃引擎不参与首屏和普通上传/同步操作。桌面用户将鼠标移到令牌按钮时才导入，移动端、减少动态/透明效果时保留静态外观。没有替换原生主按钮的焦点或事件处理，也没有引入其他动画库。
