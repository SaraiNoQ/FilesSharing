function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function htmlResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

export function renderPasswordPage(token: string, error?: string): string {
  const safeToken = escapeHtml(token);
  const safeError = error ? `<p style="color:#b00020">${escapeHtml(error)}</p>` : '';
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Password Required</title>
  <style>
    :root { color-scheme: light dark; }
    body { max-width: 560px; margin: 80px auto; padding: 0 20px; font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; line-height: 1.6; }
    form { border: 1px solid #ddd; border-radius: 14px; padding: 20px; }
    input { width: 100%; box-sizing: border-box; padding: 10px 12px; border-radius: 10px; border: 1px solid #bbb; }
    button { margin-top: 16px; padding: 10px 14px; border-radius: 10px; border: 1px solid #888; cursor: pointer; }
  </style>
</head>
<body>
  <h1>需要密码</h1>
  <p>这个分享链接设置了访问密码。</p>
  ${safeError}
  <form method="post" action="/s/${safeToken}">
    <input name="password" type="password" placeholder="Password" autofocus required />
    <button type="submit">下载文件</button>
  </form>
</body>
</html>`;
}

export function renderMessagePage(title: string, message: string): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>
    :root { color-scheme: light dark; }
    body { max-width: 640px; margin: 80px auto; padding: 0 20px; font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; line-height: 1.6; }
  </style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <p>${escapeHtml(message)}</p>
</body>
</html>`;
}
