import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Camera,
  CheckCircle2,
  Mic,
  MicOff,
  Pause,
  Play,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Volume2,
} from "lucide-react";
import { Navbar } from "../components/Navbar";
import { SPORTS_FALLBACK, getSportFallback } from "../data/sports";
import {
  analyzeMovementSession,
  fetchAthletes,
  fetchSessions,
  sendLiveStep,
} from "../lib/api";
import {
  OneEuroFilter,
  drawPoseOverlay,
  extractAnglesFromLandmarks,
  extractFramesFromVideoFile,
  generateDemoLandmarkFrame,
  getPoseLandmarker,
} from "../lib/poseEngine";
import { createVoiceCommandListener, playWarningBeep, speakTurkish } from "../lib/voiceCoach";
import type {
  AnalysisSession,
  AthleteProfile,
  FrameInput,
  SportConfig,
  SportId,
  UserProfile,
} from "../types";

interface SistemPageProps {
  user: UserProfile | null;
  sports: SportConfig[];
  onOpenAuth: () => void;
}

export function SistemPage({ user, sports, onOpenAuth }: SistemPageProps) {
  const location = useLocation();
  const navigate = useNavigate();

  const allSports = sports.length ? sports : SPORTS_FALLBACK;
  const visibleSports = useMemo(() => {
    if (!user?.interests || user.interests.length === 0) return allSports;
    const filtered = allSports.filter((s) => user.interests.includes(s.id));
    return filtered.length ? filtered : allSports;
  }, [allSports, user]);

  const [selectedId, setSelectedId] = useState<SportId>(() => {
    const hash = location.hash.replace("#", "") as SportId;
    if (hash && allSports.some((s) => s.id === hash)) return hash;
    return visibleSports[0]?.id || "basketbol";
  });

  useEffect(() => {
    const hash = location.hash.replace("#", "") as SportId;
    if (hash && allSports.some((s) => s.id === hash)) {
      setSelectedId(hash);
    } else if (!visibleSports.some((s) => s.id === selectedId) && visibleSports[0]) {
      setSelectedId(visibleSports[0].id);
    }
  }, [location.hash, visibleSports, allSports, selectedId]);

  const sport = allSports.find((s) => s.id === selectedId) || getSportFallback(selectedId);

  const [athletes, setAthletes] = useState<AthleteProfile[]>([]);
  const [selectedAthleteId, setSelectedAthleteId] = useState<number | null>(null);
  const [sportSessions, setSportSessions] = useState<AnalysisSession[]>([]);
  const [filterChoice, setFilterChoice] = useState<"one_euro" | "butterworth" | "moving_avg">("one_euro");

  // Training / active stage state
  const [trainingMode, setTrainingMode] = useState(false);
  const [paused, setPaused] = useState(false);
  const [sourceType, setSourceType] = useState<"camera" | "demo">("camera");
  const [elapsedSec, setElapsedSec] = useState(0);
  const [frameCounter, setFrameCounter] = useState(0);
  const [jointCount, setJointCount] = useState(0);
  const [repCount, setRepCount] = useState(0);
  const [currentSet, setCurrentSet] = useState(1);
  const [liveAngles, setLiveAngles] = useState<Record<string, number>>({});
  const [coachCue, setCoachCue] = useState("");
  const [coachSeverity, setCoachSeverity] = useState<"good" | "warn" | "error">("good");
  const [liveAccuracy, setLiveAccuracy] = useState<number | null>(null);

  const [voiceListening, setVoiceListening] = useState(false);
  const [transcript, setTranscript] = useState("—");

  // Upload & analysis progress
  const [videoProgress, setVideoProgress] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);
  const recordedFramesRef = useRef<FrameInput[]>([]);
  const pausedRef = useRef(false);
  const coachStateRef = useRef("IDLE");
  const repCountRef = useRef(0);
  const lastStepApiRef = useRef(0);
  const filtersRef = useRef<Record<string, OneEuroFilter>>({});
  const voiceListenerRef = useRef<ReturnType<typeof createVoiceCommandListener> | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  pausedRef.current = paused;

  useEffect(() => {
    if (!user) return;
    fetchAthletes()
      .then((list) => {
        setAthletes(list);
        if (list.length > 0 && selectedAthleteId === null) {
          setSelectedAthleteId(list[0].id);
        }
      })
      .catch(() => {});
  }, [user, selectedAthleteId]);

  useEffect(() => {
    if (!user) return;
    fetchSessions(selectedId)
      .then(setSportSessions)
      .catch(() => setSportSessions([]));
  }, [user, selectedId]);

  useEffect(() => {
    if (!trainingMode || paused) return;
    const id = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [trainingMode, paused]);

  const stopStreams = () => {
    cancelAnimationFrame(rafRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    return () => {
      stopStreams();
      voiceListenerRef.current?.stop();
    };
  }, []);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60)
      .toString()
      .padStart(2, "0");
    const s = (sec % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  };

  const handleLiveTelemetry = async (angles: Record<string, number>, tsMs: number) => {
    const smoothed: Record<string, number> = {};
    let inBandCount = 0;
    const totalKeys = Object.keys(sport.targets).length;

    for (const [k, v] of Object.entries(angles)) {
      if (!filtersRef.current[k]) filtersRef.current[k] = new OneEuroFilter();
      const sv = Number(filtersRef.current[k].filter(v, tsMs).toFixed(1));
      smoothed[k] = sv;
      const meta = sport.targets[k];
      if (meta && Math.abs(sv - meta.ideal) <= meta.tolerance) {
        inBandCount += 1;
      }
    }
    setLiveAngles(smoothed);
    if (totalKeys > 0) {
      setLiveAccuracy(Math.round((inBandCount / totalKeys) * 100));
    }

    if (tsMs - lastStepApiRef.current >= 260) {
      lastStepApiRef.current = tsMs;
      try {
        const res = await sendLiveStep({
          sport_id: sport.id,
          state: coachStateRef.current,
          rep_count: repCountRef.current,
          angles: smoothed,
          timestamp_ms: tsMs,
        });
        coachStateRef.current = res.state;
        repCountRef.current = res.rep_count;
        setRepCount(res.rep_count);
        const calcSet = Math.min(
          sport.sets,
          Math.floor(res.rep_count / Math.max(1, sport.reps_per_set)) + 1
        );
        setCurrentSet(calcSet);
        setCoachCue(res.cue_text);
        setCoachSeverity(res.severity);
        if (!res.form_ok && user?.voice_enabled !== false) {
          playWarningBeep(user?.voice_volume ?? 0.7);
        }
        if (res.voice_cue && user?.voice_enabled !== false) {
          speakTurkish(res.voice_cue, true, user?.voice_volume ?? 0.85);
        }
      } catch {
        // ignore transient error
      }
    }
  };

  const startTraining = async (mode: "camera" | "demo") => {
    stopStreams();
    setErrorMsg(null);
    recordedFramesRef.current = [];
    filtersRef.current = {};
    coachStateRef.current = "IDLE";
    repCountRef.current = 0;
    setRepCount(0);
    setCurrentSet(1);
    setElapsedSec(0);
    setFrameCounter(0);
    setJointCount(0);
    setPaused(false);
    setSourceType(mode);
    setTrainingMode(true);
    const intro = `${sport.name} başlıyor. ${sport.set_label}. Hazır ol.`;
    setCoachCue(intro);
    setCoachSeverity("good");
    speakTurkish(intro, user?.voice_enabled !== false, user?.voice_volume ?? 0.85, true);

    if (mode === "demo") {
      let step = 0;
      const startTime = performance.now();
      const loop = () => {
        if (!pausedRef.current) {
          const canvas = canvasRef.current;
          if (canvas) {
            if (canvas.width !== 640) {
              canvas.width = 640;
              canvas.height = 480;
            }
            const ctx = canvas.getContext("2d");
            const ts = Math.round(performance.now() - startTime);
            const lms = generateDemoLandmarkFrame(sport.id, step * 0.12, step);
            const rawAngles = extractAnglesFromLandmarks(lms);
            if (ctx) {
              drawPoseOverlay(ctx, canvas.width, canvas.height, lms, rawAngles, sport, false);
            }
            setFrameCounter((c) => c + 1);
            setJointCount(lms.length);
            if (step % 2 === 0 && recordedFramesRef.current.length < 360) {
              recordedFramesRef.current.push({ timestamp_ms: ts, landmarks: lms });
            }
            void handleLiveTelemetry(rawAngles, ts);
            step += 1;
          }
        }
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
      return;
    }

    // Real Webcam + MediaPipe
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
      const landmarker = await getPoseLandmarker();
      let lastTs = -1;
      let sampleGate = 0;

      const loop = () => {
        if (!streamRef.current || !videoRef.current || !canvasRef.current) return;
        if (!pausedRef.current && videoRef.current.readyState >= 2) {
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
            canvas.width = video.videoWidth || 640;
            canvas.height = video.videoHeight || 480;
          }
          const now = Math.max(lastTs + 1, Math.round(performance.now()));
          lastTs = now;
          const result = landmarker.detectForVideo(video, now);
          const ctx = canvas.getContext("2d");
          setFrameCounter((c) => c + 1);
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
            if (sampleGate % 2 === 0 && recordedFramesRef.current.length < 360) {
              recordedFramesRef.current.push({ timestamp_ms: now, landmarks: lms });
            }
            sampleGate += 1;
            void handleLiveTelemetry(rawAngles, now);
          } else if (ctx) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            setJointCount(0);
          }
        }
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch (err) {
      stopStreams();
      setTrainingMode(false);
      setErrorMsg(
        err instanceof Error
          ? `Kamera açılamadı: ${err.message}. Kamerasız denemek için "Örnek Sporcu Modu" veya "Video Yükle" seçeneğini kullanın.`
          : "Kamera erişimi başarısız."
      );
    }
  };

  const finishAndSaveReport = async () => {
    stopStreams();
    voiceListenerRef.current?.stop();
    setVoiceListening(false);
    setSubmitting(true);
    setErrorMsg(null);

    try {
      const frames = recordedFramesRef.current;
      if (frames.length < 8) {
        setTrainingMode(false);
        setErrorMsg(
          "Kayıtta analiz için yeterli iskelet karesi toplanamadı (en az 8 kare gerekir). Lütfen kameranın karşısında tam hareketi yapın veya Örnek Sporcu Modunu deneyin."
        );
        return;
      }

      const session = await analyzeMovementSession({
        sport_id: sport.id,
        athlete_id: selectedAthleteId,
        source_type: sourceType,
        filter_choice: filterChoice,
        duration_sec: Math.max(1, elapsedSec),
        sets_completed: currentSet,
        reps_completed: Math.max(1, repCount),
        frames,
      });
      setTrainingMode(false);
      navigate(`/rapor?session=${session.id}&sport=${sport.id}`);
    } catch (err) {
      setTrainingMode(false);
      setErrorMsg(err instanceof Error ? err.message : "Analiz sırasında hata oluştu.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleVideoFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setErrorMsg(null);
    setVideoProgress(1);
    setSubmitting(true);
    try {
      const frames = await extractFramesFromVideoFile(file, (pct) => setVideoProgress(pct));
      const session = await analyzeMovementSession({
        sport_id: sport.id,
        athlete_id: selectedAthleteId,
        source_type: "video",
        filter_choice: filterChoice,
        duration_sec: Math.max(1, Math.round(frames.length / 12)),
        sets_completed: 1,
        reps_completed: 1,
        frames,
      });
      navigate(`/rapor?session=${session.id}&sport=${sport.id}`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Video analiz edilemedi. Lütfen kişinin tam göründüğü bir MP4/WebM videosu seçin."
      );
    } finally {
      setVideoProgress(null);
      setSubmitting(false);
    }
  };

  const toggleVoiceCommand = () => {
    if (voiceListening) {
      voiceListenerRef.current?.stop();
      setVoiceListening(false);
      return;
    }
    const listener = createVoiceCommandListener(
      (txt, matched) => {
        setTranscript(txt);
        if (matched === "pause") setPaused(true);
        if (matched === "resume" || matched === "start") setPaused(false);
        if (matched === "finish") void finishAndSaveReport();
        if (matched === "rep_count") {
          speakTurkish(
            `Şu ana kadar ${repCountRef.current} tekrar tamamlandı`,
            true,
            user?.voice_volume ?? 0.85,
            true
          );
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

  const bestScore = sportSessions.length
    ? Math.max(...sportSessions.map((s) => s.uyum_skoru))
    : null;
  const lastDate = sportSessions[0]?.created_at
    ? new Date(sportSessions[0].created_at).toLocaleDateString("tr-TR")
    : null;

  return (
    <div className="min-h-screen bg-[#0c0e14] text-[#d4d8df]">
      <Navbar mode="app" user={user} onOpenAuth={onOpenAuth} />

      <main className="mx-auto max-w-[1340px] px-4 py-7 sm:px-6">
        {!trainingMode ? (
          <>
            {/* Top Sport Pills + Athlete/Filter bar */}
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {visibleSports.map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => setSelectedId(sp.id)}
                    className={`rounded-full px-4 py-1.5 text-sm font-bold transition ${
                      selectedId === sp.id
                        ? "bg-[#d3fa3c] text-[#131809]"
                        : "border border-[#2f3540] bg-[#161a22] text-[#d4d8df] hover:border-[#3d4450]"
                    }`}
                  >
                    {sp.name}
                  </button>
                ))}
                {visibleSports.length < allSports.length && (
                  <Link
                    to="/ayarlar"
                    className="rounded-full border border-dashed border-[#3d4450] px-3 py-1.5 text-xs font-semibold text-[#acb1bb] no-underline hover:border-[#d3fa3c] hover:text-[#d3fa3c]"
                  >
                    + Branş Ekle
                  </Link>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                {athletes.length > 0 && (
                  <select
                    value={selectedAthleteId ?? ""}
                    onChange={(e) => setSelectedAthleteId(Number(e.target.value))}
                    className="rounded-full border border-[#2f3540] bg-[#161a22] px-3 py-1.5 font-semibold text-[#f4f5f8]"
                  >
                    {athletes.map((a) => (
                      <option key={a.id} value={a.id}>
                        Sporcu: {a.name}
                      </option>
                    ))}
                  </select>
                )}
                <div className="flex items-center gap-1 rounded-full border border-[#2f3540] bg-[#161a22] px-3 py-1.5">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[#d3fa3c]" />
                  <select
                    value={filterChoice}
                    onChange={(e) =>
                      setFilterChoice(
                        e.target.value as "one_euro" | "butterworth" | "moving_avg"
                      )
                    }
                    className="bg-transparent font-semibold text-[#f4f5f8] outline-none"
                  >
                    <option value="one_euro" className="bg-[#161a22]">
                      Filtre: Tek Euro (Önerilen)
                    </option>
                    <option value="butterworth" className="bg-[#161a22]">
                      Filtre: Butterworth
                    </option>
                    <option value="moving_avg" className="bg-[#161a22]">
                      Filtre: Hareketli Ortalama
                    </option>
                  </select>
                </div>
              </div>
            </div>

            {errorMsg && (
              <div className="mb-5 rounded-2xl border border-[#f75d59]/40 bg-[#f75d59]/10 px-4 py-3 text-sm text-[#f75d59]">
                {errorMsg}
              </div>
            )}

            {/* Main 2-column grid matching simulation */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Left Column */}
              <div className="space-y-5 lg:col-span-7">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-[#d3fa3c]">
                    {sport.category}
                  </div>
                  <div className="mt-1 flex flex-wrap items-baseline gap-3">
                    <h1 className="text-4xl font-extrabold text-[#f4f5f8]">{sport.name}</h1>
                    <span className="text-sm font-semibold text-[#d3fa3c]">
                      · {sport.subtitle}
                    </span>
                  </div>
                  <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-[#acb1bb]">
                    {sport.description}
                  </p>
                </div>

                {/* 4 KPI Meta Cards */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="mizan-surf p-3.5">
                    <div className="text-[11px] font-bold uppercase text-[#acb1bb]">SÜRE</div>
                    <div className="mt-1 text-base font-extrabold text-[#f4f5f8]">
                      {sport.duration_label}
                    </div>
                  </div>
                  <div className="mizan-surf p-3.5">
                    <div className="text-[11px] font-bold uppercase text-[#acb1bb]">SET</div>
                    <div className="mt-1 text-base font-extrabold text-[#f4f5f8]">
                      {sport.set_label}
                    </div>
                  </div>
                  <div className="mizan-surf p-3.5">
                    <div className="text-[11px] font-bold uppercase text-[#acb1bb]">
                      HEDEF BÖLGE
                    </div>
                    <div className="mt-1 text-base font-extrabold text-[#f4f5f8]">
                      {sport.target_region}
                    </div>
                  </div>
                  <div className="mizan-surf p-3.5">
                    <div className="text-[11px] font-bold uppercase text-[#acb1bb]">ZORLUK</div>
                    <div className="mt-1 text-base font-extrabold text-[#f4f5f8]">
                      {sport.difficulty}
                    </div>
                  </div>
                </div>

                {/* Target Angles Card */}
                <div className="mizan-card p-5">
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-[#f4f5f8]">
                      HEDEF AÇILAR
                    </h2>
                    <span className="text-xs text-[#acb1bb]">antrenmanda canlı ölçülür</span>
                  </div>
                  <div className="space-y-4">
                    {Object.entries(sport.targets).map(([key, meta]) => (
                      <div key={key}>
                        <div className="flex items-baseline justify-between">
                          <div>
                            <div className="text-sm font-semibold text-[#f4f5f8]">{meta.label}</div>
                            <div className="text-[11px] text-[#acb1bb]">
                              hedef {meta.ideal}° ±{meta.tolerance}
                            </div>
                          </div>
                          <div className="text-sm font-extrabold text-[#58cd78]">{meta.ideal}°</div>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full rounded-full bg-[#58cd78]" />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Main Launch CTAs */}
                <div className="space-y-3">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => startTraining("camera")}
                    className="btn-volt w-full py-4 text-base"
                  >
                    Antrenmana Başla ▶
                  </button>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="video/mp4,video/webm,video/*"
                      className="hidden"
                      onChange={handleVideoFileUpload}
                    />
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => fileInputRef.current?.click()}
                      className="btn-ghost flex items-center justify-center gap-2 py-2.5 text-xs"
                    >
                      <Upload className="h-4 w-4 text-[#d3fa3c]" />
                      {videoProgress !== null
                        ? `Video İşleniyor (%${videoProgress})...`
                        : "Video Yükle ve Analiz Et (MP4/WebM)"}
                    </button>

                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => startTraining("demo")}
                      className="btn-ghost flex items-center justify-center gap-2 py-2.5 text-xs text-[#d3fa3c]"
                    >
                      <Sparkles className="h-4 w-4" />
                      Örnek Sporcu Modu (Kamerasız Test)
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-5 pt-1 text-xs text-[#acb1bb]">
                    <span className="flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#d3fa3c]" /> Kamera açılır
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#d3fa3c]" /> Sesli komut açılır
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#d3fa3c]" /> Tekrarlar sayılır
                    </span>
                  </div>
                </div>
              </div>

              {/* Right Sidebar (.spside) */}
              <div className="space-y-4 lg:col-span-5">
                <div className="mizan-card p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-sm font-bold uppercase tracking-wider text-[#f4f5f8]">
                      KAMERA
                    </h2>
                    <span className="text-xs text-[#acb1bb]">webcam gerekir</span>
                  </div>
                  <div className="flex min-h-[270px] flex-col items-center justify-center rounded-2xl border border-[#2f3540] bg-[#11141c] p-6 text-center">
                    <Camera className="h-9 w-9 text-[#3d4450]" />
                    <div className="mt-3 text-sm font-bold text-[#f4f5f8]">Kamera hazır</div>
                    <p className="mt-1 max-w-[230px] text-xs text-[#acb1bb]">
                      Antrenmana başlarken kendiliğinden açılır veya{" "}
                      <Link to="/kamera" className="font-semibold text-[#d3fa3c] underline">
                        test ekranını aç
                      </Link>
                    </p>
                  </div>
                </div>

                <div className="mizan-card p-5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold uppercase tracking-wider text-[#f4f5f8]">
                      SESLİ KOMUT
                    </h2>
                    <span className="text-xs text-[#acb1bb]">Türkçe destekli</span>
                  </div>
                  <p className="mt-2.5 text-xs text-[#acb1bb]">
                    Antrenman sırasında söyle:{" "}
                    <strong className="text-[#f4f5f8]">
                      “başla”, “dur”, “devam”, “bitir”, “kaç tekrar”
                    </strong>
                  </p>
                </div>

                <div className="mizan-card p-5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold uppercase tracking-wider text-[#f4f5f8]">
                      BU SPORDA
                    </h2>
                    <span className="text-xs text-[#acb1bb]">
                      {sportSessions.length === 0 ? "ilk antrenman" : `${sportSessions.length} kayıt`}
                    </span>
                  </div>
                  <div className="mt-2.5 text-sm font-semibold text-[#d4d8df]">
                    {bestScore !== null ? (
                      <div className="flex items-center justify-between">
                        <span className="text-[#58cd78]">
                          En iyi Uyum: %{bestScore.toFixed(0)} · {lastDate}
                        </span>
                        <Link
                          to={`/rapor?sport=${sport.id}`}
                          className="text-xs font-bold text-[#d3fa3c] underline"
                        >
                          Raporları Gör →
                        </Link>
                      </div>
                    ) : (
                      "Henüz kayıt yok"
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Quick-Switch Mini Cards */}
            <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {allSports
                .filter((s) => s.id !== sport.id)
                .map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => setSelectedId(sp.id)}
                    className="mizan-card p-3.5 text-left transition hover:border-[#d3fa3c]"
                  >
                    <div className="text-sm font-bold text-[#f4f5f8]">{sp.name}</div>
                    <div className="mt-0.5 text-xs text-[#acb1bb]">{sp.set_label}</div>
                  </button>
                ))}
            </div>
          </>
        ) : (
          /* Active Workout Stage (#screen-train) */
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <div className="mizan-card relative overflow-hidden p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-[#58cd78]/20 px-3 py-1 text-xs font-bold text-[#58cd78]">
                      {sourceType === "camera" ? "KAMERA AÇIK" : "ÖRNEK SPORCU AKTİF"}
                    </span>
                    <span className="text-xs font-bold uppercase text-[#acb1bb]">
                      {sport.name} · ANTRENMAN
                    </span>
                  </div>
                  <span className="flex items-center gap-1.5 rounded-full bg-[#f75d59]/20 px-3 py-1 text-xs font-bold text-[#f75d59]">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-[#f75d59]" />
                    KAYIT
                  </span>
                </div>

                <div className="relative aspect-[16/11] w-full overflow-hidden rounded-2xl border border-[#2f3540] bg-[#0a0c11]">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className={`h-full w-full -scale-x-100 object-cover ${
                      sourceType === "camera" ? "block" : "hidden"
                    }`}
                  />
                  <canvas
                    ref={canvasRef}
                    className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                  />

                  {/* Telemetry overlay */}
                  <div className="absolute left-3 top-3 flex gap-2 text-[11px] font-bold">
                    <span className="rounded-lg bg-[#0c0e14]/80 px-2.5 py-1 text-[#acb1bb]">
                      KARE {frameCounter}
                    </span>
                    <span className="rounded-lg bg-[#0c0e14]/80 px-2.5 py-1 text-[#d3fa3c]">
                      EKLEM {jointCount}
                    </span>
                    <span className="rounded-lg bg-[#0c0e14]/80 px-2.5 py-1 text-[#58cd78]">
                      MOD {sport.is_static_hold ? "STATİK" : "DİNAMİK"}
                    </span>
                  </div>

                  {/* Frosted Timer Box */}
                  <div className="absolute bottom-3 left-3 right-3 rounded-2xl border border-[#2f3540] bg-[#0c0e14]/85 p-3.5 backdrop-blur-md">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-[#f4f5f8]">
                        {formatTimer(elapsedSec)} / {sport.duration_min}:00
                      </span>
                      <div className="flex items-center gap-4">
                        <span>
                          Set: <strong className="text-[#f4f5f8]">{currentSet} / {sport.sets}</strong>
                        </span>
                        <span>
                          Tekrar: <strong className="text-[#d3fa3c]">{repCount} / {sport.reps_per_set}</strong>
                        </span>
                        <span>
                          Doğruluk:{" "}
                          <strong className="text-[#58cd78]">
                            {liveAccuracy !== null ? `%${liveAccuracy}` : "—"}
                          </strong>
                        </span>
                      </div>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#242a35]">
                      <div
                        className="h-full bg-[#d3fa3c] transition-all"
                        style={{
                          width: `${Math.min(100, (elapsedSec / (sport.duration_min * 60)) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Sidebar (.tside) */}
            <div className="space-y-4 lg:col-span-4">
              <div className="mizan-card p-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-[#f4f5f8]">Antrenman Durumu</h2>
                  <span
                    className={`text-xs font-bold ${
                      paused ? "text-[#f8d14f]" : "text-[#58cd78]"
                    }`}
                  >
                    {paused ? "duraklatıldı" : "kayıt"}
                  </span>
                </div>
                <div className="mt-3 text-4xl font-extrabold text-[#d3fa3c]">
                  {repCount} <span className="text-base font-semibold text-[#acb1bb]">tekrar</span>
                </div>
                <div className="mt-3 grid grid-cols-5 gap-1.5">
                  {Array.from({ length: sport.sets }, (_, i) => (
                    <div
                      key={i}
                      className={`h-2 rounded-full ${
                        i + 1 <= currentSet ? "bg-[#d3fa3c]" : "bg-[#242a35]"
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="mizan-card p-5">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-1.5 text-sm font-bold text-[#f4f5f8]">
                    <Volume2 className="h-4 w-4 text-[#d3fa3c]" />
                    Sesli Koç
                  </h2>
                  <span className="text-xs text-[#acb1bb]">Türkçe</span>
                </div>
                <div
                  className={`mt-3 rounded-xl border p-3 text-xs leading-relaxed ${
                    coachSeverity === "error"
                      ? "border-[#f75d59]/50 bg-[#f75d59]/10 text-[#f4f5f8]"
                      : coachSeverity === "warn"
                      ? "border-[#f8d14f]/50 bg-[#f8d14f]/10 text-[#f4f5f8]"
                      : "border-[#2f3540] bg-[#1c212b] text-[#d4d8df]"
                  }`}
                >
                  {coachCue}
                </div>

                <button
                  type="button"
                  onClick={toggleVoiceCommand}
                  className={`mt-3 flex w-full items-center justify-center gap-1.5 rounded-full border py-2 text-xs font-bold ${
                    voiceListening
                      ? "border-[#d3fa3c] bg-[#d3fa3c]/15 text-[#d3fa3c]"
                      : "border-[#2f3540] bg-[#1c212b] text-[#f4f5f8]"
                  }`}
                >
                  {voiceListening ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
                  {voiceListening ? "🎙 Sesli Komut: Dinliyor" : "🎙 Sesli Komut Aç"}
                </button>
                <div className="mt-2 text-xs text-[#acb1bb]">
                  Algılanan: <span className="text-[#f4f5f8]">{transcript}</span>
                </div>
              </div>

              <div className="mizan-card p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-bold text-[#f4f5f8]">Canlı Açılar</h2>
                  <span className="text-xs text-[#acb1bb]">hedef aralık</span>
                </div>
                {Object.keys(liveAngles).length === 0 ? (
                  <p className="text-xs text-[#acb1bb]">
                    Kamera açılınca açılar burada ölçülür.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {Object.entries(sport.targets).map(([key, meta]) => {
                      const val = liveAngles[key] ?? meta.ideal;
                      const inBand = Math.abs(val - meta.ideal) <= meta.tolerance;
                      return (
                        <div key={key} className="flex items-center justify-between text-xs">
                          <span className="text-[#d4d8df]">{meta.label}</span>
                          <span className={inBand ? "font-bold text-[#58cd78]" : "font-bold text-[#f75d59]"}>
                            {Math.round(val)}° / {meta.ideal}°
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => setPaused((p) => !p)}
                  className="btn-ghost flex w-full items-center justify-center gap-1.5 py-2.5 text-sm"
                >
                  {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                  {paused ? "Devam Et" : "Duraklat"}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={finishAndSaveReport}
                  className="btn-volt flex w-full items-center justify-center gap-1.5 py-3 text-sm"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {submitting ? "Biyomekanik Analiz Hesaplanıyor..." : "Bitir ve Raporu Gör"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopStreams();
                    setTrainingMode(false);
                  }}
                  className="w-full py-2 text-xs font-semibold text-[#acb1bb] hover:text-[#f4f5f8]"
                >
                  Spor Ekranına Dön
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
