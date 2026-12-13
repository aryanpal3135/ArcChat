import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ArcChat",
  description: "End-to-end messaging web client modeled after Signal",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="bg-slate-50 text-slate-900">{children}</body>
    </html>
  );
}
