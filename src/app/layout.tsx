import type { Metadata } from "next";
import { SiteFooter } from "@/components/SiteFooter";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "대회 목록 · 공정한 온라인 퀴즈 대회", template: "%s · 공정한 온라인 퀴즈 대회" },
  description: "출제자가 대회를 열고, 응시자가 5분 안에 풀며, 누구나 순위표를 읽는 퀴즈 대회 앱",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko">
      <body>
        <main className="site-main">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
