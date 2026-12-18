import type { Metadata } from 'next';
import './workbench.css';

export const metadata: Metadata = {
  title: 'FilesSharing',
  description: '文件分享和跨设备剪贴板。',
  referrer: 'no-referrer',
};

export default function RootLayout({children}: Readonly<{children: React.ReactNode}>) {
  return <html lang="zh-CN"><body className="workbench-screen">{children}</body></html>;
}
