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

脚本只取当前文本，不后台监听；确认发送后输入上传令牌。网页登录使用查看令牌，可搜索、复制和删除；刷新后会恢复此浏览器已保存的令牌；共用设备用完请清除。单条最多 16 KiB（UTF-8），记录只展示最近 7 天；复用现有 30 分钟清理计划删除过期正文。

## 在现有 Cloudflare 资源上发布

1. 核对当前账号和 `wrangler.toml`，不要新建同名 D1 或替换 R2。先 `npm run db:migrate:remote`（新增表，不修改原表）。
2. 按现有流程部署 Worker，再用 `npx wrangler secret put CLIPBOARD_READ_TOKEN` 和 `npx wrangler secret put CLIPBOARD_WRITE_TOKEN` 分别设置两枚生产令牌。未配置时，文件分享照常工作，剪贴板 API 拒绝访问。
3. 先验证旧的上传和分享链接，再用 HTTPS 地址运行脚本并查看历史。不配置覆盖 `no-store` 的缓存规则。若回滚 Worker，可保留新增表，不必删除剪贴板记录。

不要同步敏感正文。D1 存明文，不是端到端加密。清理或手动删除只从当前表移除，不等于历史备份立即删除。令牌输入和测试文字请勿混用。

## 验收

`npm run typecheck`。在**可丢弃的本地实例**中，用导出的三枚本地令牌运行 `node scripts/smoke-clipboard.mjs`，会验证文件与剪贴板两条链路。脚本会创建并撤销一条测试分享、上传并删除一条测试剪贴板记录；不要对生产执行。

## Windows 全局快捷键

使用 Windows PowerShell（5.1）在仓库根目录运行：

```powershell
powershell.exe -NoProfile -STA -File .\scripts\Start-ClipboardHotkey.ps1 -Server https://你的文件分享域名
```

启动时输入一次上传令牌，令牌仅在本次进程内保留；不写入配置、不设开机启动。窗口可最小化，在其他应用里按 **Ctrl+Shift+F9** 即上传当前纯文本，关闭窗口即停止。状态只显示结果，不显示正文。若快捷键被占用，程序会报错而不是静默失败。短数字验证码、64 位十六进制字符串和部分应用明确标记为私密的内容会被跳过；**这不能识别所有密码或密钥**。先用无敏感信息的测试文字试传，并在 `/clipboard` 验证。原来的单次确认脚本仍可用。

### 远端确认清单

从当前生产 Worker 确认账号、Worker 名、原 R2/D1 绑定与域名；检查现有版本，留存回滚点。先运行迁移和部署 dry-run，再运行远端迁移、设置两枚独立的 Worker secrets 并部署新代码。验证 `/healthz`、首页与 `/clipboard`，并用不含敏感信息的测试记录验证上传、查找和删除。不要把令牌贴到聊天、提交或命令行参数里。

## 网页直接发送与跨设备取回

首页与 `/clipboard` 共用同一工作台。点「管理令牌」分别填写管理（上传文件）、查看（读取剪贴板）和上传（发送剪贴板）令牌，按需要填写即可；令牌保存在此站点的浏览器本地存储中，不跨设备同步；共用设备请在用完后点击「清除令牌」。部署端仍须配置两枚不同的剪贴板密钥。

- 在编辑框手动粘贴，或点击「粘贴」主动读取系统剪贴板；浏览器拒绝时可用系统快捷键。确认正文后再点击「同步文字」。
- 在另一设备填写查看令牌，点击「刷新」，即可获取同一 Worker 的最近记录，再点「复制」。不自动写入系统剪贴板，也不会检测在线设备。
- 此界面更新不更改 D1 表、R2、域名或触发器，无需为它单独执行迁移。发布前核对生产 Worker 当前的变量与密钥；沿用版本上传及切换流量流程。

## Liquid Glass 界面与接口

| 功能 | 请求与限制 |
| --- | --- |
| 分享文件 | `POST /api/upload`，管理令牌；multipart `file`、`ttlSeconds`（默认 86400，最大 2592000）、可选 `maxDownloads`（1–1000000，省略表示不限）和 `password`。沿用部署端文件大小上限和返回的 `url`、`filename`、`expiresAt`（Unix 秒）、`maxDownloads`、`passwordProtected`。网络错误或 5xx 后不自动重传。 |
| 发送文字 | `POST /api/clipboard/clips`，上传令牌，JSON `{text}`；UTF-8 最大 16384 B，成功返回真实记录 ID。 |
| 读取与搜索 | `GET /api/clipboard/clips`，查看令牌；沿用 `X-Clip-Search`、`before`、`items` 和 `next`，历史限 7 天。 |
| 删除 | `DELETE /api/clipboard/clips/:id`，查看令牌。删除影响该 Worker 的所有客户端；不立即清除备份。 |
| 鉴权错误 | 401 要求重新填相应令牌；503 指向 Worker 的读写秘密配置。表单草稿和文件选择不会为更新令牌而丢失。 |

背景光带、文件夹和标志是重绘的独立 SVG，不裁剪合成原型。没有后端在线状态、自动推送、后台读剪贴板或新的数据迁移。复制受限时会显示可选中的全文。

`npm run build:motion` 可复建已提交的 GSAP + Flip 资源。动效资源与业务脚本分离，加载失败或关闭动效时，原操作仍然可用。上线沿用原 Worker 版本发布流程，不需执行迁移或触发器发布。
