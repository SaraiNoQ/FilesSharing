#!/usr/bin/env bash
# Run from Git Bash on Windows: bash deploy.sh
set -Eeuo pipefail

die() { printf '错误：%s\n' "$*" >&2; exit 1; }
yes=0
case ${1:-} in
  --yes) yes=1; shift ;;
  '') ;;
  --help|-h) printf '用法：bash deploy.sh [--yes]\n'; exit 0 ;;
  *) die '用法：bash deploy.sh [--yes]' ;;
esac
[[ $# == 0 ]] || die '用法：bash deploy.sh [--yes]'

cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
[[ -f wrangler.toml && -f package-lock.json ]] || die '请将脚本放在 FilesSharing 仓库根目录。'
command -v git >/dev/null || die '未找到 Git。'
command -v node >/dev/null || die '请先安装 Node.js 22 或以上版本。'
node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 22 ? 1 : 0)' ||
  die '需要 Node.js 22 或以上版本。'
npm_bin=npm
npx_bin=npx
if command -v npm.cmd >/dev/null && command -v npx.cmd >/dev/null; then
  npm_bin=npm.cmd
  npx_bin=npx.cmd
fi
command -v "$npm_bin" >/dev/null && command -v "$npx_bin" >/dev/null ||
  die '未找到 npm 或 npx。'

[[ $(git branch --show-current) == master ]] || die '请先切换到 master 分支。'
git diff --quiet && git diff --cached --quiet || die '有未提交修改，请先处理。'

printf '\n[1/4] 更新 master\n'
git pull --ff-only origin master
[[ $(git rev-parse HEAD) == "$(git rev-parse FETCH_HEAD)" ]] || die '本地 master 含未推送提交，不发布。'

printf '\n[2/4] 安装依赖并构建\n'
"$npm_bin" ci
"$npm_bin" run build
[[ -s web/out/index.html && -s web/out/clipboard/index.html && -s web/out/next-script-hashes.json ]] ||
  die '静态构建产物不完整，停止发布。'

printf '\n目标：Cloudflare Worker files-sharing\n'
printf '请确认当前 Cloudflare 账号及生产变量与 wrangler.toml 一致，尤其是 SHARE_BASE_URL。\n'
if (( ! yes )); then
  printf '确认后将上传并切换 100%% 生产流量。输入 y 继续：[y/N] '
  IFS= read -r answer || die '未收到确认，未上传。'
  [[ $answer == y || $answer == Y ]] || die '已取消，未上传。'
fi

out=$(mktemp)
trap 'rm -f -- "$out"' EXIT
node_out=$out
if command -v cygpath >/dev/null; then node_out=$(cygpath -m "$out"); fi

printf '\n[3/4] 上传 Worker 版本（尚未切流量）\n'
WRANGLER_OUTPUT_FILE_PATH="$node_out" "$npx_bin" wrangler versions upload --name files-sharing --keep-vars
version_id=$(node --input-type=commonjs -e '
  const fs = require("node:fs");
  const rows = fs.readFileSync(process.argv[1], "utf8").split(/\r?\n/).filter(line => line.trim()).map(line => JSON.parse(line));
  const uploads = rows.filter(row => row.type === "version-upload");
  const record = uploads[0];
  if (uploads.length !== 1 || record.worker_name !== "files-sharing" ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(record.version_id ?? "")) process.exit(1);
  process.stdout.write(record.version_id);
' "$node_out") || die '无法确定本次上传的版本 ID，未切换生产流量。'

printf '\n[4/4] 将版本 %s 切换至 100%% 生产流量\n' "$version_id"
"$npx_bin" wrangler versions deploy "${version_id}@100%" --name files-sharing --yes
printf '\n部署完成：https://files-sharing.sarainoq.cn/\n'
