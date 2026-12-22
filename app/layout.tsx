import type { Metadata } from "next";
import "./globals.css";
import AuthGuard from "@/components/AuthGuard";
import AppearanceProvider from "@/components/AppearanceProvider";

export const metadata: Metadata = {
  title: "SiteQube",
  description: "SiteQube ERP workspace",
  icons: {
    icon: "/icon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className="h-full antialiased"
    >
      <body className="min-h-screen bg-gray-100">
        <AppearanceProvider>
          <AuthGuard>{children}</AuthGuard>
        </AppearanceProvider>
      </body>
    </html>
  );
}
