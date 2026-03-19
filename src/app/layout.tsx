import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Disk Block Creator - 원판 디자이너",
  description: "원판 블록을 디자인하고 PNG로 내보내기",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body className="antialiased min-h-screen">{children}</body>
    </html>
  );
}
