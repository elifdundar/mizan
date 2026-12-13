import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BookmarkCheck, Download, FileSpreadsheet, FileText, Sparkles } from "lucide-react";
import { Navbar } from "../components/Navbar";
import { ReferenceCurveChart } from "../components/ReferenceCurveChart";
import { Skeleton3DViewer } from "../components/Skeleton3DViewer";
import { SPORTS_FALLBACK, getSportFallback } from "../data/sports";
import {
  downloadReportFile,
  fetchSessionById,
  fetchSessions,
  toggleReferenceSession,
} from "../lib/api";
import type { AnalysisSession, SportConfig, SportId, UserProfile } from "../types";

interface RaporPageProps {
  user: UserProfile | null;
  sports: SportConfig[];
  onOpenAuth: () => void;
}

export function RaporPage({ user, sports, onOpenAuth }: RaporPageProps) {
  const [searchParams] = useSearchParams();
  const initialSessionId = searchParams.get("session") ? Number(searchParams.get("session")) : null;
  const initialSport = (searchParams.get("sport") as SportId) || undefined;

  const allSports = sports.length ? sports : SPORTS_FALLBACK;
  const [sportFilter, setSportFilter] = useState<SportId | "all">(initialSport || "all");
  const [rangeMode, setRangeMode] = useState<"last" | "last5" | "all">("last");

  const [sessions, setSessions] = useState<AnalysisSession[]>([]);
  const [activeSession, setActiveSession] = useState<AnalysisSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloadErr, setDownloadErr] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    fetchSessions(sportFilter === "all" ? undefined : sportFilter)
      .then(async (list) => {
        setSessions(list);
        const targetId = initialSessionId && list.some((s) => s.id === initialSessionId)
          ? initialSessionId
          : list[0]?.id;
        if (targetId) {
          const full = await fetchSessionById(targetId);
          setActiveSession(full);
        } else {
          setActiveSession(null);
        }
      })
      .catch(() => {
        setSessions([]);
        setActiveSession(null);
      })
      .finally(() => setLoading(false));
  }, [user, sportFilter, initialSessionId]);

  const selectSession = async (id: number) => {
    try {
      const full = await fetchSessionById(id);
      setActiveSession(full);
    } catch {
      // ignore
    }
  };

  const handleToggleRef = async () => {
    if (!activeSession) return;
    try {
      const updated = await toggleReferenceSession(activeSession.id);
      setActiveSession((prev) =>
        prev ? { ...prev, is_personal_reference: updated.is_personal_reference } : prev
      );
      setSessions((prev) =>
        prev.map((s) =>
          s.id === updated.id ? { ...s, is_personal_reference: updated.is_personal_reference } : s
        )
      );
    } catch {
      // ignore
    }
  };

  const handleDownload = async (fmt: "pdf" | "csv") => {
    if (!activeSession) return;
    setDownloadErr(null);
    try {
      await downloadReportFile(activeSession.id, fmt);
    } catch (err) {
      setDownloadErr(err instanceof Error ? err.message : "İndirme başarısız.");
    }
  };

  const chartSessions = useMemo(() => {
    const ordered = [...sessions].reverse();
    const sliced = rangeMode === "last5" ? ordered.slice(-5) : ordered;
    return sliced.map((s, idx) => ({
      name: `#${idx + 1} (${getSportFallback(s.sport_id).name.slice(0, 3)})`,
      uyum: s.uyum_skoru,
      risk: s.cozulme_riski,
      tekrar: s.reps_completed,
    }));
  }, [sessions, rangeMode]);

  const filterSeriesData = useMemo(() => {
    const ser = activeSession?.filter_comparison?.series;
    if (!ser || !ser.raw) return [];
    return ser.raw.map((_, i) => ({
      idx: i + 1,
      ham: ser.raw[i],
      tek_euro: ser.one_euro?.[i] ?? ser.raw[i],
      butterworth: ser.butterworth?.[i] ?? ser.raw[i],
      hareketli_ort: ser.moving_avg?.[i] ?? ser.raw[i],
    }));
  }, [activeSession]);

  const activeSportCfg = activeSession ? getSportFallback(activeSession.sport_id) : null;

  return (
    <div className="min-h-screen bg-[#0c0e14] text-[#d4d8df]">
      <Navbar mode="app" user={user} onOpenAuth={onOpenAuth} />

      <main className="mx-auto max-w-[1340px] px-4 py-8 sm:px-6">
        {/* Header */}
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-[#d3fa3c]">
              ANALİZ &amp; BİYOMEKANİK RAPORLAR
            </div>
            <h1 className="mt-1 text-3xl font-extrabold text-[#f4f5f8]">
              {activeSportCfg ? `${activeSportCfg.name} Raporu` : "Antrenman Raporları"}{" "}
              <span className="text-base font-semibold text-[#acb1bb]">
                · {sessions.length === 0 ? "Kayıt yok" : `${sessions.length} antrenman`}
              </span>
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={sportFilter}
              onChange={(e) => setSportFilter(e.target.value as SportId | "all")}
              className="rounded-full border border-[#2f3540] bg-[#161a22] px-3.5 py-1.5 text-xs font-bold text-[#f4f5f8]"
            >
              <option value="all">Tüm Branşlar</option>
              {allSports.map((sp) => (
                <option key={sp.id} value={sp.id}>
                  {sp.name}
                </option>
              ))}
            </select>

            <div className="flex rounded-full border border-[#2f3540] bg-[#161a22] p-0.5 text-xs font-bold">
              {(
                [
                  ["last", "Son Antrenman"],
                  ["last5", "Son 5 Antrenman"],
                  ["all", "Tümü"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setRangeMode(key)}
                  className={`rounded-full px-3 py-1 transition ${
                    rangeMode === key ? "bg-[#d3fa3c] text-[#131809]" : "text-[#acb1bb]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {loading ? (
          <div className="mizan-card p-10 text-center text-sm text-[#acb1bb]">
            Raporlar yükleniyor...
          </div>
        ) : !activeSession ? (
          <div className="mizan-card p-10 text-center">
            <h2 className="text-xl font-bold text-[#f4f5f8]">Henüz kayıtlı analiz yok</h2>
            <p className="mt-2 text-sm text-[#acb1bb]">
              Antrenman ekranından kameranı açarak, videonu yükleyerek veya Örnek Sporcu Modu ile ilk
              analizini başlatabilirsin.
            </p>
            <Link to="/sistem" className="btn-volt mt-5 inline-block px-6 py-2.5 text-sm no-underline">
              Yeni Antrenman Başlat →
            </Link>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Session switcher + Export Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {sessions.slice(0, 6).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => selectSession(s.id)}
                    className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                      activeSession.id === s.id
                        ? "border-[#d3fa3c] bg-[#d3fa3c]/15 text-[#d3fa3c]"
                        : "border-[#2f3540] bg-[#161a22] text-[#acb1bb]"
                    }`}
                  >
                    #{s.id} {getSportFallback(s.sport_id).name} (%{Math.round(s.uyum_skoru)})
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleRef}
                  className={`flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                    activeSession.is_personal_reference
                      ? "border-[#58cd78] bg-[#58cd78]/15 text-[#58cd78]"
                      : "border-[#2f3540] bg-[#161a22] text-[#f4f5f8]"
                  }`}
                >
                  <BookmarkCheck className="h-3.5 w-3.5" />
                  {activeSession.is_personal_reference
                    ? "Kişisel Referans (Aktif)"
                    : "Kişisel Referans Yap"}
                </button>
                <button
                  type="button"
                  onClick={() => handleDownload("pdf")}
                  className="btn-volt flex items-center gap-1.5 px-4 py-1.5 text-xs"
                >
                  <FileText className="h-3.5 w-3.5" />
                  PDF İndir (Türkçe)
                </button>
                <button
                  type="button"
                  onClick={() => handleDownload("csv")}
                  className="btn-ghost flex items-center gap-1.5 px-4 py-1.5 text-xs"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-[#58cd78]" />
                  CSV İndir (Excel)
                </button>
              </div>
            </div>

            {downloadErr && (
              <div className="rounded-xl border border-[#f75d59]/40 bg-[#f75d59]/10 px-4 py-2 text-xs text-[#f75d59]">
                {downloadErr}
              </div>
            )}

            {/* 4 Metric Cards */}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <div className="mizan-card p-5">
                <div className="text-xs font-bold uppercase text-[#acb1bb]">UYUM SKORU</div>
                <div className="mt-2 text-3xl font-extrabold text-[#d3fa3c]">
                  %{activeSession.uyum_skoru.toFixed(0)}
                </div>
                <div className="mt-1 text-xs text-[#acb1bb]">
                  DTW mesafesi: {activeSession.dtw_distance.toFixed(1)}
                </div>
              </div>
              <div className="mizan-card p-5">
                <div className="text-xs font-bold uppercase text-[#acb1bb]">ÇÖZÜLME RİSKİ</div>
                <div
                  className={`mt-2 text-3xl font-extrabold ${
                    activeSession.cozulme_riski >= 35 ? "text-[#f75d59]" : "text-[#58cd78]"
                  }`}
                >
                  %{activeSession.cozulme_riski.toFixed(0)}
                </div>
                <div className="mt-1 text-xs text-[#acb1bb]">Baskı altında form bozulma olasılığı</div>
              </div>
              <div className="mizan-card p-5">
                <div className="text-xs font-bold uppercase text-[#acb1bb]">TOPLAM TEKRAR</div>
                <div className="mt-2 text-3xl font-extrabold text-[#f4f5f8]">
                  {activeSession.reps_completed}{" "}
                  <span className="text-sm font-semibold text-[#acb1bb]">tekrar</span>
                </div>
                <div className="mt-1 text-xs text-[#acb1bb]">
                  {activeSession.sets_completed} set · {activeSession.duration_sec} sn
                </div>
              </div>
              <div className="mizan-card p-5">
                <div className="text-xs font-bold uppercase text-[#acb1bb]">ATIŞ PENCERESİ</div>
                <div className="mt-2 text-xl font-extrabold text-[#f4f5f8]">
                  Kare {activeSession.shot_window?.start_frame ?? 0}–
                  {activeSession.shot_window?.end_frame ?? 0}
                </div>
                <div className="mt-1 text-xs text-[#acb1bb]">
                  {activeSession.reference_type === "kisisel"
                    ? "Kişisel İmza Referansı"
                    : "Standart Branş Referansı"}
                </div>
              </div>
            </div>

            {/* 3D Skeleton Viewer + Reference Corridor Chart */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="lg:col-span-6">
                <Skeleton3DViewer
                  frames={activeSession.landmarks_3d || []}
                  sportName={activeSportCfg?.name || activeSession.sport_id}
                />
              </div>
              <div className="lg:col-span-6">
                {activeSession.curves && (
                  <ReferenceCurveChart
                    curves={activeSession.curves}
                    jointAverages={activeSession.joint_averages}
                    referenceType={activeSession.reference_type}
                  />
                )}
              </div>
            </div>

            {/* SHAP Explainability + Turkish Coach Evaluation */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="mizan-card p-5 lg:col-span-5">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#b78cf7]">
                  <Sparkles className="h-4 w-4" />
                  AÇIKLANABİLİR YAPAY ZEKA (SHAP)
                </div>
                <h2 className="mt-1 text-lg font-bold text-[#f4f5f8]">
                  Puanı Etkileyen Sebepler (%)
                </h2>
                <div className="mt-4 space-y-3">
                  {activeSession.shap_contributions.map((item) => (
                    <div key={item.key}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#f4f5f8]">{item.label}</span>
                        <span className="font-bold text-[#d3fa3c]">%{item.share_pct}</span>
                      </div>
                      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-[#242a35]">
                        <div
                          className="h-full rounded-full bg-[#b78cf7]"
                          style={{ width: `${Math.min(100, item.share_pct)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mizan-card p-5 lg:col-span-7">
                <div className="text-xs font-bold uppercase tracking-wider text-[#d3fa3c]">
                  KOÇ DEĞERLENDİRMESİ · SADE TÜRKÇE ÖNERİLER
                </div>
                <h2 className="mt-1 text-lg font-bold text-[#f4f5f8]">
                  Neyin Neden Bozulduğu ve Sonraki Adım
                </h2>
                <p className="mt-3 rounded-2xl border border-[#2f3540] bg-[#1c212b] p-4 text-sm leading-relaxed text-[#f4f5f8]">
                  {activeSession.coaching_summary}
                </p>
                <div className="mt-4 space-y-2">
                  {activeSession.coaching_actions.map((act, i) => (
                    <div
                      key={i}
                      className="flex items-start gap-2.5 rounded-xl border border-[#2f3540] bg-[#161a22] px-3.5 py-2.5 text-xs text-[#d4d8df]"
                    >
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#d3fa3c] text-[11px] font-extrabold text-[#131809]">
                        {i + 1}
                      </span>
                      <span>{act}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* 3-Filter Comparison + Joint Averages */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="mizan-card p-5 lg:col-span-7">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-[#64a6fe]">
                      SİNYAL PÜRÜZSÜZLEŞTİRME KARŞILAŞTIRMASI
                    </div>
                    <h2 className="text-base font-bold text-[#f4f5f8]">
                      Tek Euro vs Butterworth vs Hareketli Ortalama
                    </h2>
                  </div>
                </div>

                {activeSession.filter_comparison?.metrics && (
                  <div className="mb-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {Object.entries(activeSession.filter_comparison.metrics).map(([k, m]) => (
                      <div
                        key={k}
                        className={`rounded-xl border p-3 ${
                          k === "one_euro"
                            ? "border-[#d3fa3c] bg-[#d3fa3c]/10"
                            : "border-[#2f3540] bg-[#1c212b]"
                        }`}
                      >
                        <div className="text-xs font-bold text-[#f4f5f8]">{m.name}</div>
                        <div className="mt-1 text-xs text-[#acb1bb]">
                          Titreşim Azaltma: <strong className="text-[#58cd78]">%{m.jitter_reduction_pct}</strong>
                        </div>
                        <div className="text-xs text-[#acb1bb]">
                          Gecikme: <strong className="text-[#f4f5f8]">{m.lag_ms} ms</strong> · RMSE: {m.rmse_deg}°
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="h-[200px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={filterSeriesData} margin={{ top: 5, right: 12, left: -16, bottom: 0 }}>
                      <CartesianGrid stroke="#2f3540" strokeDasharray="3 3" />
                      <XAxis dataKey="idx" stroke="#acb1bb" fontSize={10} />
                      <YAxis stroke="#acb1bb" fontSize={10} domain={["auto", "auto"]} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#161a22",
                          border: "1px solid #2f3540",
                          borderRadius: "10px",
                          fontSize: "11px",
                        }}
                      />
                      <Line type="monotone" dataKey="ham" stroke="#acb1bb" strokeWidth={1.2} dot={false} name="Ham" />
                      <Line type="monotone" dataKey="tek_euro" stroke="#d3fa3c" strokeWidth={2.5} dot={false} name="Tek Euro" />
                      <Line type="monotone" dataKey="butterworth" stroke="#64a6fe" strokeWidth={1.8} dot={false} name="Butterworth" />
                      <Line type="monotone" dataKey="hareketli_ort" stroke="#f8d14f" strokeWidth={1.5} dot={false} name="Hareketli Ort." />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="mizan-card p-5 lg:col-span-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-base font-bold text-[#f4f5f8]">Ortalama Açılar</h2>
                  <span className="text-xs text-[#acb1bb]">hedefe göre</span>
                </div>
                <div className="space-y-3">
                  {Object.values(activeSession.joint_averages).map((j) => (
                    <div
                      key={j.key}
                      className="flex items-center justify-between rounded-xl border border-[#2f3540] bg-[#1c212b] px-3.5 py-2.5"
                    >
                      <div>
                        <div className="text-sm font-bold text-[#f4f5f8]">{j.label}</div>
                        <div className="text-xs text-[#acb1bb]">
                          Hedef: {j.ideal}° ±{j.tolerance}°
                        </div>
                      </div>
                      <div className="text-right">
                        <div
                          className={`text-base font-extrabold ${
                            j.in_band ? "text-[#58cd78]" : "text-[#f75d59]"
                          }`}
                        >
                          {j.measured}°
                        </div>
                        <div className="text-[11px] text-[#acb1bb]">
                          {j.signed_diff >= 0 ? `+${j.signed_diff}°` : `${j.signed_diff}°`}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Trend Line & Bar Charts across sessions */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="mizan-card p-5">
                <h2 className="mb-3 text-base font-bold text-[#f4f5f8]">
                  {rangeMode === "last5" ? "Son 5 Antrenman Trendi" : "Uyum Skoru Gelişimi"}
                </h2>
                <div className="h-[220px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartSessions}>
                      <CartesianGrid stroke="#2f3540" strokeDasharray="3 3" />
                      <XAxis dataKey="name" stroke="#acb1bb" fontSize={11} />
                      <YAxis domain={[0, 100]} stroke="#acb1bb" fontSize={11} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#161a22",
                          border: "1px solid #2f3540",
                          borderRadius: "10px",
                          fontSize: "12px",
                        }}
                      />
                      <Line type="monotone" dataKey="uyum" stroke="#d3fa3c" strokeWidth={3} name="Uyum Skoru (%)" />
                      <Line type="monotone" dataKey="risk" stroke="#f75d59" strokeWidth={2} name="Çözülme Riski (%)" />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="mizan-card p-5">
                <h2 className="mb-3 text-base font-bold text-[#f4f5f8]">Antrenman Bazında Karşılaştırma</h2>
                <div className="h-[220px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartSessions}>
                      <CartesianGrid stroke="#2f3540" strokeDasharray="3 3" />
                      <XAxis dataKey="name" stroke="#acb1bb" fontSize={11} />
                      <YAxis domain={[0, 100]} stroke="#acb1bb" fontSize={11} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#161a22",
                          border: "1px solid #2f3540",
                          borderRadius: "10px",
                          fontSize: "12px",
                        }}
                      />
                      <Bar dataKey="uyum" fill="#d3fa3c" radius={[8, 8, 0, 0]} name="Uyum (%)" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Footer actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="flex gap-3">
                <Link to="/sistem" className="btn-volt px-5 py-2.5 text-sm no-underline">
                  Yeni Antrenman
                </Link>
                <Link to="/" className="btn-ghost px-5 py-2.5 text-sm no-underline">
                  Tanıtım Sayfasına Dön
                </Link>
              </div>
              <button
                type="button"
                onClick={() => handleDownload("pdf")}
                className="flex items-center gap-1.5 text-xs font-bold text-[#d3fa3c] hover:underline"
              >
                <Download className="h-3.5 w-3.5" />
                Tam PDF Raporunu İndir
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
