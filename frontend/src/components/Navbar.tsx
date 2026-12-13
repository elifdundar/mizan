import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Menu, Settings, User as UserIcon, X } from "lucide-react";
import type { UserProfile } from "../types";

interface NavbarProps {
  mode: "landing" | "app";
  user: UserProfile | null;
  onOpenAuth: () => void;
}

export function Navbar({ mode, user, onOpenAuth }: NavbarProps) {
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isActive = (path: string) => location.pathname === path;

  return (
    <header className="sticky top-0 z-40 border-b border-[#2f3540] bg-[#0c0e14]/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1340px] items-center justify-between px-4 sm:px-6">
        {/* Left Logo + Links */}
        <div className="flex items-center gap-6">
          <Link to="/" className="flex items-center gap-2.5 text-[#f4f5f8] no-underline">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#d3fa3c] text-sm font-extrabold text-[#131809]">
              M
            </span>
            <span className="text-lg font-extrabold tracking-tight">MIZAN</span>
          </Link>

          <nav className="hidden items-center gap-1 lg:flex">
            {mode === "landing" ? (
              <>
                <a
                  href="#top"
                  className="rounded-full px-3.5 py-1.5 text-sm font-medium text-[#f4f5f8] transition hover:bg-[#1c212b]"
                >
                  Tanıtım
                </a>
                <a
                  href="#nasil-calisir"
                  className="rounded-full px-3.5 py-1.5 text-sm font-medium text-[#acb1bb] transition hover:bg-[#1c212b] hover:text-[#f4f5f8]"
                >
                  Nasıl Çalışır?
                </a>
                <a
                  href="#branslar"
                  className="rounded-full px-3.5 py-1.5 text-sm font-medium text-[#acb1bb] transition hover:bg-[#1c212b] hover:text-[#f4f5f8]"
                >
                  Spor Dalları
                </a>
                <Link
                  to="/sistem"
                  className="rounded-full px-3.5 py-1.5 text-sm font-medium text-[#acb1bb] transition hover:bg-[#1c212b] hover:text-[#f4f5f8]"
                >
                  Sisteme Git
                </Link>
              </>
            ) : (
              <>
                <Link
                  to="/"
                  className="rounded-full px-3 py-1.5 text-sm font-medium text-[#acb1bb] transition hover:bg-[#1c212b] hover:text-[#f4f5f8]"
                >
                  ← Tanıtım
                </Link>
                <Link
                  to="/sistem"
                  className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${
                    isActive("/sistem")
                      ? "bg-[#1c212b] text-[#f4f5f8]"
                      : "text-[#acb1bb] hover:bg-[#1c212b] hover:text-[#f4f5f8]"
                  }`}
                >
                  Antrenmanlar
                </Link>
                <Link
                  to="/kamera"
                  className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${
                    isActive("/kamera")
                      ? "bg-[#1c212b] text-[#f4f5f8]"
                      : "text-[#acb1bb] hover:bg-[#1c212b] hover:text-[#f4f5f8]"
                  }`}
                >
                  Canlı Kamera
                </Link>
                <Link
                  to="/rapor"
                  className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${
                    isActive("/rapor")
                      ? "bg-[#1c212b] text-[#f4f5f8]"
                      : "text-[#acb1bb] hover:bg-[#1c212b] hover:text-[#f4f5f8]"
                  }`}
                >
                  Raporlar
                </Link>
                <Link
                  to="/ayarlar"
                  className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${
                    isActive("/ayarlar")
                      ? "bg-[#1c212b] text-[#f4f5f8]"
                      : "text-[#acb1bb] hover:bg-[#1c212b] hover:text-[#f4f5f8]"
                  }`}
                >
                  <Settings className="h-3.5 w-3.5" />
                  Ayarlar
                </Link>
              </>
            )}
          </nav>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-3">
          {mode === "landing" ? (
            <>
              <span className="hidden items-center gap-2 text-xs font-bold tracking-wider text-[#acb1bb] sm:flex">
                <span className="h-2 w-2 rounded-full bg-[#d3fa3c]" />
                TARAYICI TABANLI
              </span>
              <Link to="/sistem" className="btn-volt px-4 py-2 text-sm no-underline">
                Sistemi Aç →
              </Link>
            </>
          ) : (
            <>
              <span className="hidden items-center gap-2 text-xs font-bold tracking-wider text-[#acb1bb] md:flex">
                <span className="h-2 w-2 rounded-full bg-[#d3fa3c]" />
                SİSTEM HAZIR
              </span>
              <button
                type="button"
                onClick={onOpenAuth}
                className="btn-ghost hidden items-center gap-1.5 px-3 py-1.5 text-xs sm:flex"
              >
                <UserIcon className="h-3.5 w-3.5 text-[#d3fa3c]" />
                <span>{user ? user.full_name : "Giriş"}</span>
              </button>
              <Link to="/rapor" className="btn-volt px-4 py-1.5 text-sm no-underline">
                Raporlar
              </Link>
            </>
          )}

          {/* Mobile Menu Toggle (fixes narrow viewport fallback) */}
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Menüyü aç"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[#2f3540] bg-[#161a22] text-[#f4f5f8] lg:hidden"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="border-t border-[#2f3540] bg-[#161a22] px-4 py-3 lg:hidden">
          <div className="flex flex-col gap-1.5">
            {mode === "landing" ? (
              <>
                <a href="#nasil-calisir" onClick={() => setMobileOpen(false)} className="rounded-xl px-3 py-2 text-sm text-[#d4d8df] hover:bg-[#1c212b]">
                  Nasıl Çalışır?
                </a>
                <a href="#branslar" onClick={() => setMobileOpen(false)} className="rounded-xl px-3 py-2 text-sm text-[#d4d8df] hover:bg-[#1c212b]">
                  Spor Dalları
                </a>
                <Link to="/sistem" onClick={() => setMobileOpen(false)} className="rounded-xl px-3 py-2 text-sm font-semibold text-[#d3fa3c] hover:bg-[#1c212b]">
                  Sisteme Git →
                </Link>
              </>
            ) : (
              <>
                <Link to="/" onClick={() => setMobileOpen(false)} className="rounded-xl px-3 py-2 text-sm text-[#acb1bb] hover:bg-[#1c212b]">
                  ← Tanıtım
                </Link>
                <Link to="/sistem" onClick={() => setMobileOpen(false)} className="rounded-xl px-3 py-2 text-sm font-semibold text-[#f4f5f8] hover:bg-[#1c212b]">
                  Antrenmanlar
                </Link>
                <Link to="/kamera" onClick={() => setMobileOpen(false)} className="rounded-xl px-3 py-2 text-sm font-semibold text-[#f4f5f8] hover:bg-[#1c212b]">
                  Canlı Kamera
                </Link>
                <Link to="/rapor" onClick={() => setMobileOpen(false)} className="rounded-xl px-3 py-2 text-sm font-semibold text-[#f4f5f8] hover:bg-[#1c212b]">
                  Raporlar
                </Link>
                <Link to="/ayarlar" onClick={() => setMobileOpen(false)} className="rounded-xl px-3 py-2 text-sm font-semibold text-[#f4f5f8] hover:bg-[#1c212b]">
                  Ayarlar & İlgi Alanları
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onOpenAuth();
                  }}
                  className="rounded-xl px-3 py-2 text-left text-sm font-semibold text-[#d3fa3c] hover:bg-[#1c212b]"
                >
                  Hesap: {user ? user.full_name : "Giriş Yap"}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
