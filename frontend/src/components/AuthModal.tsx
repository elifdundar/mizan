import { useState } from "react";
import { ShieldCheck, X } from "lucide-react";
import { SPORTS_FALLBACK } from "../data/sports";
import { loginAccount, loginDemo, registerAccount } from "../lib/api";
import type { SportId, UserProfile } from "../types";

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  currentUser: UserProfile | null;
  onAuthenticated: (user: UserProfile) => void;
}

export function AuthModal({ open, onClose, currentUser, onAuthenticated }: AuthModalProps) {
  const [tab, setTab] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [interests, setInterests] = useState<SportId[]>(["basketbol", "tenis", "sinav"]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const toggleInterest = (id: SportId) => {
    setInterests((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((x) => x !== id) : prev;
      }
      return [...prev, id];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const user =
        tab === "login"
          ? await loginAccount(email, password)
          : await registerAccount({ email, full_name: fullName, password, interests });
      onAuthenticated(user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "İşlem başarısız.");
    } finally {
      setBusy(false);
    }
  };

  const handleDemo = async () => {
    setError(null);
    setBusy(true);
    try {
      const user = await loginDemo();
      onAuthenticated(user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Demo girişi başarısız.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="mizan-card relative w-full max-w-md p-6">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full p-1.5 text-[#acb1bb] hover:bg-[#1c212b] hover:text-[#f4f5f8]"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-4 flex items-center gap-2 text-xs font-bold tracking-wider text-[#d3fa3c]">
          <ShieldCheck className="h-4 w-4" />
          BCRYPT + JWT GÜVENLİ OTURUM
        </div>
        <h2 className="text-xl font-extrabold text-[#f4f5f8]">
          {currentUser ? `Aktif Hesap: ${currentUser.full_name}` : "MİZAN Antrenör Girişi"}
        </h2>
        <p className="mt-1 text-xs text-[#acb1bb]">
          Her antrenör yalnızca kendi sporcularını ve analiz raporlarını görür.
        </p>

        <div className="mt-4 flex gap-2 rounded-full bg-[#1c212b] p-1">
          <button
            type="button"
            onClick={() => setTab("login")}
            className={`flex-1 rounded-full py-1.5 text-xs font-bold transition ${
              tab === "login" ? "bg-[#d3fa3c] text-[#131809]" : "text-[#acb1bb]"
            }`}
          >
            Giriş Yap
          </button>
          <button
            type="button"
            onClick={() => setTab("register")}
            className={`flex-1 rounded-full py-1.5 text-xs font-bold transition ${
              tab === "register" ? "bg-[#d3fa3c] text-[#131809]" : "text-[#acb1bb]"
            }`}
          >
            Yeni Hesap
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {tab === "register" && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#acb1bb]">Ad Soyad</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Örn. Elif Dündar"
                className="w-full rounded-xl border border-[#2f3540] bg-[#1c212b] px-3 py-2 text-sm text-[#f4f5f8] outline-none focus:border-[#d3fa3c]"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#acb1bb]">E-posta</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="antrenor@mizan.app"
              className="w-full rounded-xl border border-[#2f3540] bg-[#1c212b] px-3 py-2 text-sm text-[#f4f5f8] outline-none focus:border-[#d3fa3c]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#acb1bb]">Şifre</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="En az 6 karakter"
              className="w-full rounded-xl border border-[#2f3540] bg-[#1c212b] px-3 py-2 text-sm text-[#f4f5f8] outline-none focus:border-[#d3fa3c]"
            />
          </div>

          {tab === "register" && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#acb1bb]">
                İlgi Alanların (en az 1 seçili kalır)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {SPORTS_FALLBACK.map((sp) => {
                  const selected = interests.includes(sp.id);
                  return (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => toggleInterest(sp.id)}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                        selected
                          ? "border-[#d3fa3c] bg-[#d3fa3c]/15 text-[#d3fa3c]"
                          : "border-[#2f3540] bg-[#1c212b] text-[#acb1bb]"
                      }`}
                    >
                      {sp.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-[#f75d59]/40 bg-[#f75d59]/10 px-3 py-2 text-xs text-[#f75d59]">
              {error}
            </div>
          )}

          <button type="submit" disabled={busy} className="btn-volt w-full py-2.5 text-sm">
            {busy ? "İşleniyor..." : tab === "login" ? "Giriş Yap" : "Hesap Oluştur"}
          </button>
        </form>

        <div className="mt-3 border-t border-[#2f3540] pt-3">
          <button type="button" onClick={handleDemo} disabled={busy} className="btn-ghost w-full py-2 text-xs">
            Demo Antrenör Hesabına Geç (demo@mizan.app)
          </button>
        </div>
      </div>
    </div>
  );
}
