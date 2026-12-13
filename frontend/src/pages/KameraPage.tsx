import { useEffect, useRef, useState } from "react";
import { Activity, Camera, CameraOff, Mic, MicOff, Sparkles } from "lucide-react";
import { Navbar } from "../components/Navbar";
import { SPORTS_FALLBACK, getSportFallback } from "../data/sports";
import { sendLiveStep } from "../lib/api";
import {
  OneEuroFilter,
  drawPoseOverlay,
  extractAnglesFromLandmarks,
  generateDemoLandmarkFrame,
  getPoseLandmarker,
} from "../lib/poseEngine";
import { createVoiceCommandListener, playWarningBeep, speakTurkish } from "../lib/voiceCoach";
import type { SportConfig, SportId, UserProfile } from "../types";

interface KameraPageProps {
  user: UserProfile | null;
  sports: SportConfig[];
  onOpenAuth: () => void;
}

export function KameraPage({ user, sports, onOpenAuth }: KameraPageProps) {
  const [sportId, setSportId] = useState<SportId>("basketbol");
  const sport = sports.find((s) => s.id === sportId) || getSportFallback(sportId);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);

  const [camActive, setCamActive] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [camError, setCamError] = useState<string | null>(null);
  const [modelStatus, setModelStatus] = useState<"hazir" | "yukleniyor" | "aktif" | "hata">("hazir");

  const [fps, setFps] = useState(0);
  const [jointCount, setJointCount] = useState(0);
  const [repCount, setRepCount] = useState(0);
  const [liveAngles, setLiveAngles] = useState<Record<string, number>>({});
  const [coachBanner, setCoachBanner] = useState<{
    text: string;
    severity: "good" | "warn" | "error";
  }>({ text: "Kamerayı aç veya Örnek Sporcu Modunu başlat.", severity: "good" });

  const [voiceListening, setVoiceListening] = useState(false);
  const [transcript, setTranscript] = useState("—");

  const coachStateRef = useRef("IDLE");
  const repCountRef = useRef(0);
  const lastStepApiRef = useRef(0);
  const filtersRef = useRef<Record<string, OneEuroFilter>>({
    dirsek: new OneEuroFilter(),
    omuz: new OneEuroFilter(),
    diz: new OneEuroFilter(),
    govde: new OneEuroFilter(),
  });

  const voiceListenerRef = useRef<ReturnType<typeof createVoiceCommandListener> | null>(null);

  const stopAll = () => {
    cancelAnimationFrame(rafRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCamActive(false);
    setDemoMode(false);
    setFps(0);
    setJointCount(0);
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
  };

  useEffect(() => {
    return () => {
      stopAll();
      voiceListenerRef.current?.stop();
    };
  }, []);

  const processLiveAngles = async (angles: Record<string, number>, tsMs: number) => {
    // Smooth angles via 1 Euro Filter
    const smoothed: Record<string, number> = {};
    for (const [k, v] of Object.entries(angles)) {
      if (!filtersRef.current[k]) filtersRef.current[k] = new OneEuroFilter();
      smoothed[k] = Number(filtersRef.current[k].filter(v, tsMs).toFixed(1));
    }
    setLiveAngles(smoothed);

    // Throttle live-step API evaluation to ~4 Hz
    if (tsMs - lastStepApiRef.current >= 260) {
      lastStepApiRef.current = tsMs;
      try {
        const res = await sendLiveStep({
          sport_id: sportId,
          state: coachStateRef.current,
          rep_count: repCountRef.current,
          angles: smoothed,
          timestamp_ms: tsMs,
        });
        coachStateRef.current = res.state;
        repCountRef.current = res.rep_count;
        setRepCount(res.rep_count);
        setCoachBanner({ text: res.cue_text, severity: res.severity });
        if (!res.form_ok && user?.voice_enabled !== false) {
          playWarningBeep(user?.voice_volume ?? 0.7);
        }
        if (res.voice_cue && user?.voice_enabled !== false) {
          speakTurkish(res.voice_cue, true, user?.voice_volume ?? 0.85);
        }
      } catch {
        // ignore transient network blip
      }
    }
  };

  const startWebcam = async () => {
    stopAll();
    setCamError(null);
    setModelStatus("yukleniyor");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 960 }, height: { ideal: 720 }, facingMode: "user" },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCamActive(true);
      const landmarker = await getPoseLandmarker();
      setModelStatus("aktif");

      let lastTs = -1;
      let frameCounter = 0;
      let fpsWindowStart = performance.now();

      const loop = () => {
        if (!streamRef.current || !videoRef.current || !canvasRef.current) return;
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (video.readyState >= 2) {
          if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
            canvas.width = video.videoWidth || 640;
            canvas.height = video.videoHeight || 480;
          }
          const now = Math.max(lastTs + 1, Math.round(performance.now()));
          lastTs = now;
          const result = landmarker.detectForVideo(video, now);
          const ctx = canvas.getContext("2d");
          if (result.landmarks && result.landmarks.length > 0 && ctx) {
            const lms = result.landmarks[0].map((p) => ({
              x: p.x,
              y: p.y,
              z: p.z,
              visibility: p.visibility ?? 0.95,
            }));
            setJointCount(lms.length);
            const rawAngles = extractAnglesFromLandmarks(lms);
            drawPoseOverlay(ctx, canvas.width, canvas.height, lms, rawAngles, sport, true);
            void processLiveAngles(rawAngles, now);
          } else if (ctx) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            setJointCount(0);
          }
        }
        frameCounter += 1;
        const elapsed = performance.now() - fpsWindowStart;
        if (elapsed >= 1000) {
          setFps(Math.round((frameCounter * 1000) / elapsed));
          frameCounter = 0;
          fpsWindowStart = performance.now();
        }
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch (err) {
      setModelStatus("hata");
      setCamError(
        err instanceof Error
          ? `Kamera açılamadı (${err.message}). Kamerasız test için 'Örnek Sporcu Modu'nu kullanabilirsiniz.`
          : "Kamera erişimi reddedildi veya cihaz bulunamadı."
      );
      stopAll();
    }
  };

  const startDemoFeed = () => {
    stopAll();
    setCamError(null);
    setDemoMode(true);
    setModelStatus("aktif");
    coachStateRef.current = "IDLE";
    repCountRef.current = 0;
    setRepCount(0);

    let step = 0;
    let frameCounter = 0;
    let fpsStart = performance.now();

    const loop = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (canvas.width !== 640) {
        canvas.width = 640;
        canvas.height = 480;
      }
      const ctx = canvas.getContext("2d");
      const now = performance.now();
      const lms = generateDemoLandmarkFrame(sportId, step * 0.11, step);
      const rawAngles = extractAnglesFromLandmarks(lms);
      if (ctx) {
        drawPoseOverlay(ctx, canvas.width, canvas.height, lms, rawAngles, sport, false);
      }
      setJointCount(lms.length);
      void processLiveAngles(rawAngles, now);

      step += 1;
      frameCounter += 1;
      if (now - fpsStart >= 1000) {
        setFps(Math.round((frameCounter * 1000) / (now - fpsStart)));
        frameCounter = 0;
        fpsStart = now;
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
  };

  const toggleVoice = () => {
    if (voiceListening) {
      voiceListenerRef.current?.stop();
      setVoiceListening(false);
      return;
    }
    const listener = createVoiceCommandListener(
      (txt, matched) => {
        setTranscript(txt);
        if (matched === "start") void startWebcam();
        if (matched === "pause" || matched === "finish") stopAll();
        if (matched === "rep_count") {
          speakTurkish(`Şu ana kadar ${repCountRef.current} tekrar yapıldı`, true, user?.voice_volume ?? 0.85, true);
        }
      },
      (listening, err) => {
        setVoiceListening(listening);
        if (err) setTranscript(err);
      }
    );
    voiceListenerRef.current = listener;
    listener.start();
  };

  return (
    <div className="min-h-screen bg-[#0c0e14] text-[#d4d8df]">
      <Navbar mode="app" user={user} onOpenAuth={onOpenAuth} />

      <main className="mx-auto max-w-[1340px] px-4 py-8 sm:px-6">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-[#d3fa3c]">
              CANLI KAMERA MODU · MEDIAPIPE 33 NOKTA + CANLI FORM KOÇU
            </div>
            <h1 className="mt-1 text-3xl font-extrabold text-[#f4f5f8]">
              Kamera ile hareket takibi
            </h1>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(sports.length ? sports : SPORTS_FALLBACK).map((sp) => (
              <button
                key={sp.id}
                type="button"
                onClick={() => {
                  setSportId(sp.id);
                  coachStateRef.current = "IDLE";
                  repCountRef.current = 0;
                  setRepCount(0);
                }}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  sportId === sp.id
                    ? "bg-[#d3fa3c] text-[#131809]"
                    : "border border-[#2f3540] bg-[#161a22] text-[#acb1bb] hover:text-[#f4f5f8]"
                }`}
              >
                {sp.name}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Camera Stage */}
          <div className="lg:col-span-8">
            <div className="mizan-card overflow-hidden p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold ${
                      camActive || demoMode
                        ? "bg-[#58cd78]/20 text-[#58cd78]"
                        : "bg-[#242a35] text-[#acb1bb]"
                    }`}
                  >
                    {camActive ? "KAMERA AÇIK" : demoMode ? "ÖRNEK SPORCU MODU" : "KAMERA KAPALI"}
                  </span>
                  <span className="rounded-full border border-[#2f3540] bg-[#1c212b] px-3 py-1 text-xs font-semibold text-[#acb1bb]">
                    POSE: {modelStatus.toUpperCase()}
                  </span>
                </div>
                <span className="text-xs font-semibold text-[#acb1bb]">
                  {sport.name} · {sport.subtitle}
                </span>
              </div>

              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-[#2f3540] bg-[#0a0c11]">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className={`h-full w-full -scale-x-100 object-cover ${camActive ? "block" : "hidden"}`}
                />
                <canvas
                  ref={canvasRef}
                  className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                />
                {!camActive && !demoMode && (
                  <div className="flex h-full flex-col items-center justify-center p-6 text-center">
                    <Camera className="h-12 w-12 text-[#3d4450]" />
                    <p className="mt-3 text-base font-bold text-[#f4f5f8]">
                      Canlı poz tespiti için kamerayı açın
                    </p>
                    <p className="mt-1 max-w-md text-xs text-[#acb1bb]">
                      MediaPipe 33 eklem noktasını doğrudan tarayıcınızda yakalar; görüntünüz hiçbir
                      sunucuya gönderilmez.
                    </p>
                  </div>
                )}

                {/* Live Form Coach Toast */}
                {(camActive || demoMode) && (
                  <div
                    className={`absolute bottom-3 left-3 right-3 rounded-xl border px-4 py-2.5 text-sm font-semibold backdrop-blur-md ${
                      coachBanner.severity === "error"
                        ? "border-[#f75d59]/60 bg-[#f75d59]/20 text-[#f4f5f8]"
                        : coachBanner.severity === "warn"
                        ? "border-[#f8d14f]/60 bg-[#f8d14f]/20 text-[#f4f5f8]"
                        : "border-[#58cd78]/50 bg-[#0c0e14]/80 text-[#d3fa3c]"
                    }`}
                  >
                    <span className="mr-2 font-bold">Canlı Form Koçu:</span>
                    {coachBanner.text}
                  </div>
                )}
              </div>

              {camError && (
                <div className="mt-3 rounded-xl border border-[#f75d59]/40 bg-[#f75d59]/10 px-4 py-2.5 text-xs text-[#f75d59]">
                  {camError}
                </div>
              )}

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#2f3540] pt-3 text-xs font-bold tracking-wider text-[#acb1bb]">
                <span>KARE: {fps} FPS</span>
                <span>EKLEM: {jointCount}</span>
                <span className="text-[#d3fa3c]">TEKRAR: {repCount}</span>
              </div>
            </div>
          </div>

          {/* Right Controls Sidebar */}
          <div className="space-y-4 lg:col-span-4">
            <div className="mizan-card p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#f4f5f8]">Kamera</h2>
                <span className="text-xs text-[#acb1bb]">
                  {camActive ? "açık" : demoMode ? "örnek mod" : "kapalı"}
                </span>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={startWebcam}
                  className="btn-volt flex flex-1 items-center justify-center gap-1.5 px-4 py-2.5 text-xs"
                >
                  <Camera className="h-4 w-4" />
                  Kamerayı Aç
                </button>
                <button
                  type="button"
                  onClick={stopAll}
                  className="btn-ghost flex items-center gap-1.5 px-4 py-2.5 text-xs"
                >
                  <CameraOff className="h-4 w-4" />
                  Kapat
                </button>
              </div>
              <button
                type="button"
                onClick={startDemoFeed}
                className="btn-ghost mt-2.5 flex w-full items-center justify-center gap-1.5 px-4 py-2 text-xs text-[#d3fa3c]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Örnek Sporcu Modu (Kamerasız Test)
              </button>
              <p className="mt-3 text-xs leading-relaxed text-[#acb1bb]">
                Görüntü bilgisayarından dışarı çıkmaz; analiz tamamen tarayıcıda yapılır.
              </p>
            </div>

            <div className="mizan-card p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#f4f5f8]">Sesli Komut</h2>
                <span className="text-xs text-[#d3fa3c]">
                  {voiceListening ? "dinliyor" : "kapalı"}
                </span>
              </div>
              <button
                type="button"
                onClick={toggleVoice}
                className={`mt-3 flex w-full items-center justify-center gap-2 rounded-full border px-4 py-2 text-xs font-bold transition ${
                  voiceListening
                    ? "border-[#d3fa3c] bg-[#d3fa3c]/15 text-[#d3fa3c]"
                    : "border-[#2f3540] bg-[#1c212b] text-[#f4f5f8]"
                }`}
              >
                {voiceListening ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                {voiceListening ? "Sesli Komut: Dinliyor" : "🎙 Sesli Komutu Aç"}
              </button>
              <p className="mt-2.5 text-xs text-[#acb1bb]">
                Komutlar: “başla”, “dur”, “devam”, “bitir”, “kaç tekrar”
              </p>
              <div className="mt-2 rounded-xl border border-[#2f3540] bg-[#1c212b] px-3 py-2 text-xs text-[#d4d8df]">
                Son algılanan: <span className="text-[#d3fa3c]">{transcript}</span>
              </div>
            </div>

            <div className="mizan-card p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-base font-bold text-[#f4f5f8]">
                  <Activity className="h-4 w-4 text-[#d3fa3c]" />
                  Canlı Açılar
                </h2>
                <span className="text-xs text-[#acb1bb]">hedef aralık</span>
              </div>

              {Object.keys(liveAngles).length === 0 ? (
                <p className="text-xs text-[#acb1bb]">Kamera açılınca açılar burada görünür.</p>
              ) : (
                <div className="space-y-3">
                  {Object.entries(sport.targets).map(([key, meta]) => {
                    const val = liveAngles[key] ?? meta.ideal;
                    const inBand = Math.abs(val - meta.ideal) <= meta.tolerance;
                    const pct = Math.max(5, Math.min(100, (val / 180) * 100));
                    return (
                      <div key={key}>
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[#f4f5f8]">{meta.label}</span>
                          <span className={inBand ? "font-bold text-[#58cd78]" : "font-bold text-[#f75d59]"}>
                            {Math.round(val)}°{" "}
                            <span className="text-[#acb1bb] font-normal">
                              (hedef {meta.ideal}° ±{meta.tolerance})
                            </span>
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#242a35]">
                          <div
                            className={`h-full rounded-full transition-all ${
                              inBand ? "bg-[#58cd78]" : "bg-[#f75d59]"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
