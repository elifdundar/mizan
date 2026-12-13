import { useEffect, useState } from "react";
import { Check, Plus, ShieldCheck, UserPlus, Volume2 } from "lucide-react";
import { Navbar } from "../components/Navbar";
import { SPORTS_FALLBACK } from "../data/sports";
import { createAthlete, fetchAthletes, updatePreferences } from "../lib/api";
import type { AthleteProfile, SportId, UserProfile } from "../types";

interface AyarlarPageProps {
  user: UserProfile | null;
  onUserUpdated: (user: UserProfile) => void;
  onOpenAuth: () => void;
}

export function AyarlarPage({ user, onUserUpdated, onOpenAuth }: AyarlarPageProps) {
  const [interests, setInterests] = useState<SportId[]>(
    user?.interests || ["basketbol", "tenis", "dart", "sinav", "mekik", "plank"]
  );
  const [voiceEnabled, setVoiceEnabled] = useState(user?.voice_enabled ?? true);
  const [voiceVolume, setVoiceVolume] = useState(user?.voice_volume ?? 0.85);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [athletes, setAthletes] = useState<AthleteProfile[]>([]);
  const [newAthleteName, setNewAthleteName] = useState("");
  const [newAthleteSport, setNewAthleteSport] = useState<SportId>("basketbol");

  useEffect(() => {
    if (user) {
      setInterests(user.interests);
      setVoiceEnabled(user.voice_enabled);
      setVoiceVolume(user.voice_volume);
      fetchAthletes().then(setAthletes).catch(() => {});
    }
  }, [user]);

  const toggleInterest = (id: SportId) => {
    setInterests((prev) => {
      if (prev.includes(id)) {
        if (prev.length <= 1) {
          setSaveMsg("En az bir branş veya egzersiz her zaman seçili kalmalıdır.");
          return prev;
        }
        return prev.filter((x) => x !== id);
      }
      return [...prev, id];
    });
  };

  const handleSavePreferences = async () => {
    setSaving(true);
    setSaveMsg(null);
    try {
      const updated = await updatePreferences({
        interests,
        voice_enabled: voiceEnabled,
        voice_volume: voiceVolume,
      });
      onUserUpdated(updated);
      localStorage.setItem("mizan_interests", JSON.stringify(updated.interests));
      setSaveMsg("Tercihler tarayıcıya ve sunucuya kaydedildi.");
    } catch (err) {
      setSaveMsg(err instanceof Error ? err.message : "Tercihler kaydedilemedi.");
    } finally {
      setSaving(false);
    }
  };

  const handleCreateAthlete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAthleteName.trim()) return;
    try {
      const created = await createAthlete({
        name: newAthleteName.trim(),
        primary_sport: newAthleteSport,
      });
      setAthletes((prev) => [...prev, created]);
      setNewAthleteName("");
    } catch {
      // ignore
    }
  };

  return (
    <div className="min-h-screen bg-[#0c0e14] text-[#d4d8df]">
      <Navbar mode="app" user={user} onOpenAuth={onOpenAuth} />

      <main className="mx-auto max-w-[1100px] px-4 py-8 sm:px-6">
        <div className="mb-6">
          <div className="text-xs font-bold uppercase tracking-wider text-[#d3fa3c]">
            KİŞİSELLEŞTİRME &amp; HESAP
          </div>
          <h1 className="mt-1 text-3xl font-extrabold text-[#f4f5f8]">
            İlgi Alanları, Sesli Koç ve Sporcular
          </h1>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Interests */}
          <div className="mizan-card p-6 lg:col-span-7">
            <h2 className="text-lg font-bold text-[#f4f5f8]">Branş &amp; Egzersiz İlgi Alanları</h2>
            <p className="mt-1 text-xs text-[#acb1bb]">
              Uygulama yalnızca seçtiğin branşlara göre sadeleşir. En az 1 alan seçili kalır.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {SPORTS_FALLBACK.map((sp) => {
                const active = interests.includes(sp.id);
                return (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => toggleInterest(sp.id)}
                    className={`flex items-center justify-between rounded-2xl border p-3.5 text-left transition ${
                      active
                        ? "border-[#d3fa3c] bg-[#d3fa3c]/10"
                        : "border-[#2f3540] bg-[#1c212b] opacity-75 hover:opacity-100"
                    }`}
                  >
                    <div>
                      <div className="text-sm font-bold text-[#f4f5f8]">{sp.name}</div>
                      <div className="text-xs text-[#acb1bb]">{sp.summary_line}</div>
                    </div>
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-full ${
                        active ? "bg-[#d3fa3c] text-[#131809]" : "border border-[#3d4450]"
                      }`}
                    >
                      {active && <Check className="h-3.5 w-3.5" />}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Voice Coach Settings */}
            <div className="mt-6 border-t border-[#2f3540] pt-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Volume2 className="h-4 w-4 text-[#d3fa3c]" />
                  <span className="text-sm font-bold text-[#f4f5f8]">Türkçe Sesli Koç</span>
                </div>
                <button
                  type="button"
                  onClick={() => setVoiceEnabled((v) => !v)}
                  className={`rounded-full px-3.5 py-1 text-xs font-bold ${
                    voiceEnabled
                      ? "bg-[#58cd78]/20 text-[#58cd78]"
                      : "bg-[#242a35] text-[#acb1bb]"
                  }`}
                >
                  {voiceEnabled ? "Açık" : "Kapalı"}
                </button>
              </div>
              <div className="mt-3 flex items-center gap-3">
                <span className="text-xs text-[#acb1bb]">Ses Seviyesi</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={voiceVolume}
                  onChange={(e) => setVoiceVolume(Number(e.target.value))}
                  className="flex-1 accent-[#d3fa3c]"
                />
                <span className="w-10 text-right text-xs font-bold text-[#f4f5f8]">
                  %{Math.round(voiceVolume * 100)}
                </span>
              </div>
            </div>

            {saveMsg && (
              <div className="mt-4 rounded-xl border border-[#d3fa3c]/40 bg-[#d3fa3c]/10 px-3 py-2 text-xs text-[#d3fa3c]">
                {saveMsg}
              </div>
            )}

            <button
              type="button"
              onClick={handleSavePreferences}
              disabled={saving}
              className="btn-volt mt-5 px-6 py-2.5 text-sm"
            >
              {saving ? "Kaydediliyor..." : "Tercihleri Kaydet"}
            </button>
          </div>

          {/* Athletes & Account */}
          <div className="space-y-6 lg:col-span-5">
            <div className="mizan-card p-6">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-bold text-[#f4f5f8]">
                  <UserPlus className="h-4 w-4 text-[#d3fa3c]" />
                  Sporcu Profilleri
                </h2>
                <span className="text-xs text-[#acb1bb]">{athletes.length} sporcu</span>
              </div>

              <div className="mt-3 space-y-2">
                {athletes.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between rounded-xl border border-[#2f3540] bg-[#1c212b] px-3 py-2"
                  >
                    <div>
                      <div className="text-sm font-semibold text-[#f4f5f8]">{a.name}</div>
                      <div className="text-[11px] uppercase text-[#acb1bb]">{a.primary_sport}</div>
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleCreateAthlete} className="mt-4 space-y-2">
                <input
                  type="text"
                  value={newAthleteName}
                  onChange={(e) => setNewAthleteName(e.target.value)}
                  placeholder="Yeni sporcu adı..."
                  className="w-full rounded-xl border border-[#2f3540] bg-[#1c212b] px-3 py-2 text-xs text-[#f4f5f8] outline-none focus:border-[#d3fa3c]"
                />
                <div className="flex gap-2">
                  <select
                    value={newAthleteSport}
                    onChange={(e) => setNewAthleteSport(e.target.value as SportId)}
                    className="flex-1 rounded-xl border border-[#2f3540] bg-[#1c212b] px-3 py-2 text-xs text-[#f4f5f8]"
                  >
                    {SPORTS_FALLBACK.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.name}
                      </option>
                    ))}
                  </select>
                  <button type="submit" className="btn-volt flex items-center gap-1 px-4 py-2 text-xs">
                    <Plus className="h-3.5 w-3.5" />
                    Ekle
                  </button>
                </div>
              </form>
            </div>

            <div className="mizan-card p-6">
              <div className="flex items-center gap-2 text-xs font-bold text-[#58cd78]">
                <ShieldCheck className="h-4 w-4" />
                HESAP VE VERİ SAHİPLİĞİ
              </div>
              <div className="mt-2 text-sm font-bold text-[#f4f5f8]">
                {user ? user.full_name : "Oturum Açılmadı"}
              </div>
              <div className="text-xs text-[#acb1bb]">{user?.email}</div>
              <button
                type="button"
                onClick={onOpenAuth}
                className="btn-ghost mt-4 w-full py-2 text-xs"
              >
                Hesap Değiştir / Yeni Hesap Aç
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
