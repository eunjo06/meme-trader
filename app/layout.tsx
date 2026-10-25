import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "밈 거래소 | 유행을 먼저 발견하는 투자",
  description: "밈의 검색 관심도를 가격으로. 가상 포인트로 밈을 거래하고 나만의 포트폴리오를 만들어 보세요.",
  other: {
    "codex-preview": "development",
  },
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body className="antialiased">{children}</body>
    </html>
  );
}
