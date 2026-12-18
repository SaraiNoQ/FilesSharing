# FilesSharing: Next.js 前端

`web/` 使用 React 和 Next.js App Router，静态导出到 `web/out`。现有 Worker 用同一域名提供页面和 API；`/s/:token`、D1、R2、cron 和生产 Secrets 不迁移。两条页面路由的 Next.js 内联引导脚本在构建时生成 CSP 哈希；未放开内联脚本。仅页面样式允许内联，以支持组件库的运行时样式。

## 本地

使用 Node.js 22+，依次运行 `npm ci`、`npm run db:migrate:local`、`npm run dev`。按现有文档在仓库根目录设置本地 `.dev.vars`。先启动完整 Worker 再测试，单独的 Next.js 开发服务器不会提供分享 API。改前端后重建静态资源或重启 `npm run dev`。

## 更新生产

Windows 推荐在仓库根目录用 Git Bash 执行 `bash deploy.sh`。脚本更新 master、安装并构建，确认生产变量后自动上传和切流量。已事先核对账号和变量时可用 `bash deploy.sh --yes` 跳过确认。脚本不执行数据库迁移，也不修改触发器。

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

`web/components/liquid-glass/` 内的文件来自上游 [MIT 组件源码](https://github.com/bilalgursen/liquid-glass/tree/eb79ea775ff7f099145a2731c4468dc756337fbf/src/components/liquid-glass)，逐字保留。

| 位置 | Liquid Glass UI |
|---|---|
| 操作按钮、历史行、文件投递入口 | GlassButton |
| 手机工作区切换 | GlassTabs |
| 令牌、密码、搜索、数值和分享链接 | GlassInput |
| 有效期菜单、显示输入 | GlassSelect、Checkbox |
| 解锁、管理及历史详情/删除弹窗 | GlassDialog |
| 工作台外层 | GlassCard |
| 分享设置一排 | GlassButtonGroup |

组件从首屏就参与渲染，不依赖悬停才创建。库自身在 WebGL 不可用时保留 CSS 后备。保留原生多行文本区（库没有等价多行控件）和隐藏文件选择器；卡片与编辑器使用官方玻璃层包裹。原生文件选择、剪贴板安全回退及 API 不变。扩大接入后，上一版按悬停延迟引擎的 27% 数字不再适用。

### 玻璃层级

一块 GlassCard 承载工作台；GlassDialog 只在需要时浮起。分享选项使用同一个 GlassButtonGroup；投递区、编辑器、读写输入和历史列表位于同一底面，不叠加单独的高光和阴影。常用动作仍是官方 GlassButton，按用途约束边缘和色彩。底层组件文件未修改。
