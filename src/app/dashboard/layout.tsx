"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import LicenseScreen from "@/components/LicenseScreen";
import { SHOP } from "@/lib/db";

const LINKS = [
  { href: "/dashboard", label: "Dashboard", icon: "📦" },
  { href: "/dashboard/sales", label: "Naya Bill", icon: "🧾" },
  { href: "/dashboard/customers", label: "Khata - Lena Hai", icon: "📒" },
  { href: "/dashboard/cash-udhar", label: "Cash Udhar - Cash Diya", icon: "💵" },
  { href: "/dashboard/history", label: "Bill History", icon: "📜" },
];

function DashboardLayoutInner({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  // 🔒 LICENSE GATE - Poore dashboard ke liye
  const [licenseOk, setLicenseOk] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const check = async () => {
      const saved = localStorage.getItem("license_key");
      if (!saved) { setChecking(false); return; }
      try {
        await invoke("verify_license", { key: saved });
        setLicenseOk(true);
      } catch {
        setLicenseOk(false);
      }
      setChecking(false);
    };
    check();
  }, []);

  // ✅ Route badle to mobile menu band
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setMenuOpen(false); }, [path]);

  const isActive = (href: string) => {
    if (href === "/dashboard") return path === "/dashboard" || path === "/dashboard/";
    return path === href || path.startsWith(href + "/");
  };

  const linkCls = (href: string) =>
    `flex items-center gap-3 px-4 py-2.5 rounded-xl font-bold text-sm transition ${
      isActive(href) ? "bg-blue-600 text-white" : "text-slate-300 hover:bg-white/10 hover:text-white"
    }`;

  if (checking) {
    return <div className="min-h-screen flex items-center justify-center">Loading {SHOP.name}...</div>;
  }

  if (!licenseOk) {
    return <LicenseScreen onUnlock={() => setLicenseOk(true)} />;
  }

  return (
    <div className="flex min-h-screen bg-slate-100">
      {/* ✅ Mobile Top Bar - sirf mobile pe */}
      <div className="md:hidden fixed top-0 left-0 right-0 z-40 bg-slate-900 text-white px-4 py-3 flex justify-between items-center">
        <p className="font-black text-sm">🧾 <span className="text-yellow-400">SIKANDAR</span> Tobacco</p>
        <button onClick={() => setMenuOpen(!menuOpen)} className="bg-white/10 px-3 py-1.5 rounded-lg font-bold text-sm">{menuOpen ? "✕ Band" : "☰ Menu"}</button>
      </div>

      {/* ✅ Mobile Drawer - menu khula ho to */}
      {menuOpen && (
        <div className="md:hidden fixed inset-0 z-50 bg-black/50" onClick={() => setMenuOpen(false)}>
          <div className="w-64 bg-slate-900 text-white p-4 h-full" onClick={(e) => e.stopPropagation()}>
            <div className="px-2 pb-4 border-b border-white/10">
              <p className="font-black text-lg">🧾 <span className="text-yellow-400">SIKANDAR</span> Tobacco</p>
              <p className="text-[11px] text-slate-400">{SHOP.address}</p>
              <p className="text-[11px] text-yellow-400 font-bold mt-1">{SHOP.phone} • {SHOP.owner}</p>
            </div>
            <nav className="space-y-1 mt-4">
              {LINKS.map((l) => (
                <Link key={l.href} href={l.href} className={linkCls(l.href)}>{l.icon} {l.label}</Link>
              ))}
            </nav>
          </div>
        </div>
      )}

      {/* ✅ Desktop Sidebar - mobile pe hidden */}
      <aside className="hidden md:flex w-60 shrink-0 bg-slate-900 text-white p-4 flex-col sticky top-0 h-screen">
        <div className="px-2 pb-4 border-b border-white/10">
          <p className="font-black text-lg leading-tight">🧾 <span className="text-yellow-400">SIKANDAR</span> <span className="text-white">Tobacco</span></p>
          <p className="text-[11px] text-slate-400">{SHOP.address} • Offline</p>
          <p className="text-[11px] text-yellow-400 font-bold mt-1">{SHOP.phone} • {SHOP.owner}</p>
        </div>
        <nav className="space-y-1 mt-4">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className={linkCls(l.href)} aria-current={isActive(l.href) ? "page" : undefined}>
              <span>{l.icon}</span> {l.label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto pt-4 border-t border-white/10">
          <p className="text-[11px] text-slate-400 px-2">{SHOP.name}<br />{SHOP.address}<br />{SHOP.owner}<br /><span className="text-yellow-400 font-bold">{SHOP.phone} | {SHOP.phone2}</span></p>
        </div>
      </aside>

      {/* ✅ Mobile pe top bar ke liye padding, Desktop pe 0 */}
      <div className="flex-1 min-w-0 pt-14 md:pt-0">{children}</div>
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="flex min-h-screen bg-slate-100"><div className="flex-1 min-w-0">{children}</div></div>}>
      <DashboardLayoutInner>{children}</DashboardLayoutInner>
    </Suspense>
  );
}