import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AuthProvider } from "@/lib/auth";
import { PWARegister } from "@/components/PWARegister";
import { AppShell } from "@/components/AppShell";

export const metadata: Metadata = {
  title: "CityVerse OS — Smart City Intelligence & Emergency Response",
  description: "AI-Powered Smart City Intelligence, Geospatial Digital Twin & Emergency Operations Platform",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#080c14",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="bg-[#080c14] text-slate-100 antialiased min-h-screen flex flex-col">
        <AuthProvider>
          <PWARegister />
          <AppShell>{children}</AppShell>
        </AuthProvider>
      </body>
    </html>
  );
}
