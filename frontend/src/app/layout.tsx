import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AuthProvider } from "@/lib/auth";
import { Navbar } from "@/components/Navbar";
import { Sidebar } from "@/components/Sidebar";
import Link from "next/link";
import { Activity, Map, Box, Compass, AlertTriangle } from "lucide-react";
import { PWARegister } from "@/components/PWARegister";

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
          <Navbar />
          <div className="flex flex-1 min-h-0 pb-16 lg:pb-0">
            <Sidebar />
            <main className="flex-1 p-3 sm:p-5 overflow-y-auto min-w-0">{children}</main>
          </div>

          <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#080c14]/95 backdrop-blur-md border-t border-slate-800 flex items-center justify-around py-2 px-1 text-[10px] text-slate-400">
            <Link href="/" className="flex flex-col items-center gap-0.5 hover:text-cyan-300">
              <Activity className="w-4 h-4 text-cyan-400" />
              <span>Command</span>
            </Link>
            <Link href="/map" className="flex flex-col items-center gap-0.5 hover:text-cyan-300">
              <Map className="w-4 h-4 text-emerald-400" />
              <span>GIS Map</span>
            </Link>
            <Link href="/digital-twin" className="flex flex-col items-center gap-0.5 hover:text-cyan-300">
              <Box className="w-4 h-4 text-purple-400" />
              <span>3D Twin</span>
            </Link>
            <Link href="/emergency" className="flex flex-col items-center gap-0.5 hover:text-cyan-300">
              <AlertTriangle className="w-4 h-4 text-red-400" />
              <span>Ops</span>
            </Link>
            <Link href="/citizen" className="flex flex-col items-center gap-0.5 hover:text-cyan-300">
              <Compass className="w-4 h-4 text-amber-400" />
              <span>Citizen</span>
            </Link>
          </nav>
        </AuthProvider>
      </body>
    </html>
  );
}
