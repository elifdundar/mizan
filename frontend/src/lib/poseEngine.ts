import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";
import type { FrameInput, LandmarkPoint, SportConfig, SportId } from "../types";

export const POSE_CONNECTIONS: Array<[number, number]> = [
  [11, 12], // shoulders
  [11, 13], [13, 15], // left arm
  [12, 14], [14, 16], // right arm
  [11, 23], [12, 24], [23, 24], // torso
  [23, 25], [25, 27], // left leg
  [24, 26], [26, 28], // right leg
  [27, 29], [29, 31], // left foot
  [28, 30], [30, 32], // right foot
  [0, 11], [0, 12], // head/neck guide
];

// Client-side 1 Euro Filter for butter-smooth real-time joint angles
export class OneEuroFilter {
  private minCutoff: number;
  private beta: number;
  private dCutoff: number;
  private xPrev: number | null = null;
  private dxPrev = 0;
  private tPrev: number | null = null;

  constructor(minCutoff = 1.1, beta = 0.04, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
  }

  private alpha(cutoff: number, dt: number): number {
    const tau = 1 / (2 * Math.PI * Math.max(cutoff, 1e-4));
    return 1 / (1 + tau / Math.max(dt, 1e-4));
  }

  filter(x: number, timestampMs: number): number {
    if (this.xPrev === null || this.tPrev === null) {
      this.xPrev = x;
      this.tPrev = timestampMs;
      return x;
    }
    const dt = Math.max((timestampMs - this.tPrev) / 1000, 1 / 120);
    const dx = (x - this.xPrev) / dt;
    const ad = this.alpha(this.dCutoff, dt);
    const dxHat = ad * dx + (1 - ad) * this.dxPrev;
    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const a = this.alpha(cutoff, dt);
    const xHat = a * x + (1 - a) * this.xPrev;
    this.xPrev = xHat;
    this.dxPrev = dxHat;
    this.tPrev = timestampMs;
    return xHat;
  }

  reset() {
    this.xPrev = null;
    this.dxPrev = 0;
    this.tPrev = null;
  }
}

function calcAngle3D(a: LandmarkPoint, b: LandmarkPoint, c: LandmarkPoint): number {
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v1z = (a.z || 0) - (b.z || 0);
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const v2z = (c.z || 0) - (b.z || 0);
  const n1 = Math.hypot(v1x, v1y, v1z);
  const n2 = Math.hypot(v2x, v2y, v2z);
  if (n1 < 1e-6 || n2 < 1e-6) return 180;
  const dot = v1x * v2x + v1y * v2y + v1z * v2z;
  const cos = Math.max(-1, Math.min(1, dot / (n1 * n2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

export function extractAnglesFromLandmarks(lms: LandmarkPoint[]): Record<string, number> {
  if (!lms || lms.length < 29) return {};
  const rightVis = [12, 14, 16, 24, 26, 28].reduce((s, i) => s + (lms[i]?.visibility ?? 1), 0);
  const leftVis = [11, 13, 15, 23, 25, 27].reduce((s, i) => s + (lms[i]?.visibility ?? 1), 0);
  const useRight = rightVis >= leftVis;

  const [sh, el, wr, hip, kn, an] = useRight ? [12, 14, 16, 24, 26, 28] : [11, 13, 15, 23, 25, 27];
  return {
    dirsek: Number(calcAngle3D(lms[sh], lms[el], lms[wr]).toFixed(1)),
    omuz: Number(calcAngle3D(lms[hip], lms[sh], lms[el]).toFixed(1)),
    diz: Number(calcAngle3D(lms[hip], lms[kn], lms[an]).toFixed(1)),
    govde: Number(calcAngle3D(lms[sh], lms[hip], lms[kn]).toFixed(1)),
  };
}

let cachedLandmarker: PoseLandmarker | null = null;
let loadingPromise: Promise<PoseLandmarker> | null = null;

export async function getPoseLandmarker(): Promise<PoseLandmarker> {
  if (cachedLandmarker) return cachedLandmarker;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    // Prefer local WASM if staged, else fallback to official MediaPipe CDN
    let vision;
    try {
      vision = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
    } catch {
      vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm"
      );
    }

    const modelAssetPath =
      "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

    try {
      cachedLandmarker = await PoseLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath, delegate: "GPU" },
        runningMode: "VIDEO",
        numPoses: 1,
      });
    } catch {
      cachedLandmarker = await PoseLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath, delegate: "CPU" },
        runningMode: "VIDEO",
        numPoses: 1,
      });
    }
    return cachedLandmarker;
  })();

  return loadingPromise;
}

export function drawPoseOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  landmarks: LandmarkPoint[],
  angles: Record<string, number>,
  sport: SportConfig,
  mirror = true
) {
  ctx.clearRect(0, 0, width, height);
  if (!landmarks || landmarks.length < 29) return;

  const mapX = (x: number) => (mirror ? (1 - x) * width : x * width);
  const mapY = (y: number) => y * height;

  // Draw bone lines
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.strokeStyle = "#d3fa3c";

  for (const [i, j] of POSE_CONNECTIONS) {
    const a = landmarks[i];
    const b = landmarks[j];
    if (!a || !b) continue;
    if ((a.visibility ?? 1) < 0.25 || (b.visibility ?? 1) < 0.25) continue;
    ctx.beginPath();
    ctx.moveTo(mapX(a.x), mapY(a.y));
    ctx.lineTo(mapX(b.x), mapY(b.y));
    ctx.stroke();
  }

  // Head circle
  const nose = landmarks[0];
  if (nose && (nose.visibility ?? 1) > 0.3) {
    ctx.beginPath();
    ctx.arc(mapX(nose.x), mapY(nose.y), 14, 0, Math.PI * 2);
    ctx.strokeStyle = "#d3fa3c";
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Joints
  for (let idx = 11; idx <= 28; idx++) {
    const pt = landmarks[idx];
    if (!pt || (pt.visibility ?? 1) < 0.25) continue;
    ctx.beginPath();
    ctx.arc(mapX(pt.x), mapY(pt.y), 5.5, 0, Math.PI * 2);
    ctx.fillStyle = idx === 14 || idx === 13 || idx === 25 || idx === 26 ? "#d3fa3c" : "#f4f5f8";
    ctx.fill();
  }

  // Floating joint degree labels
  const labelPositions: Array<{ key: string; idx: number }> = [
    { key: "dirsek", idx: 14 },
    { key: "omuz", idx: 12 },
    { key: "diz", idx: 26 },
    { key: "govde", idx: 24 },
  ];

  ctx.font = "700 12px Barlow, sans-serif";
  for (const { key, idx } of labelPositions) {
    const meta = sport.targets[key];
    const val = angles[key];
    const pt = landmarks[idx];
    if (!meta || val === undefined || !pt) continue;
    const inBand = Math.abs(val - meta.ideal) <= meta.tolerance;
    const px = mapX(pt.x) + 12;
    const py = mapY(pt.y) - 8;
    const txt = `${meta.label.toUpperCase()} ${Math.round(val)}°`;
    const tw = ctx.measureText(txt).width + 12;

    ctx.fillStyle = "rgba(12, 14, 20, 0.85)";
    ctx.beginPath();
    ctx.roundRect(px, py - 15, tw, 22, 6);
    ctx.fill();
    ctx.strokeStyle = inBand ? "#58cd78" : "#f75d59";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = inBand ? "#d3fa3c" : "#f75d59";
    ctx.fillText(txt, px + 6, py);
  }
}

// Generate realistic 33-point biomechanical motion frames for instant testing when no camera is present
export function generateDemoLandmarkFrame(sportId: SportId, phaseRad: number, jitterSeed = 0): LandmarkPoint[] {
  const s = Math.sin(phaseRad);
  const c = Math.cos(phaseRad);
  const j = Math.sin(jitterSeed * 7.3) * 0.004;

  const base: LandmarkPoint[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0.95,
  }));

  if (sportId === "sinav" || sportId === "plank") {
    const dip = sportId === "plank" ? 0.01 * s : 0.09 * ((s + 1) / 2);
    // Horizontal push-up/plank posture
    base[0] = { x: 0.25, y: 0.52 + dip, z: 0, visibility: 0.98 };
    base[11] = { x: 0.34, y: 0.56 + dip, z: -0.08, visibility: 0.98 };
    base[12] = { x: 0.34, y: 0.56 + dip, z: 0.08, visibility: 0.98 };
    base[13] = { x: 0.36, y: 0.68 + dip * 0.4, z: -0.1, visibility: 0.98 };
    base[14] = { x: 0.36, y: 0.68 + dip * 0.4, z: 0.1, visibility: 0.98 };
    base[15] = { x: 0.34, y: 0.8, z: -0.09, visibility: 0.98 };
    base[16] = { x: 0.34, y: 0.8, z: 0.09, visibility: 0.98 };
    base[23] = { x: 0.56, y: 0.62 + dip * 0.5, z: -0.06, visibility: 0.98 };
    base[24] = { x: 0.56, y: 0.62 + dip * 0.5, z: 0.06, visibility: 0.98 };
    base[25] = { x: 0.72, y: 0.71, z: -0.06, visibility: 0.98 };
    base[26] = { x: 0.72, y: 0.71, z: 0.06, visibility: 0.98 };
    base[27] = { x: 0.86, y: 0.8, z: -0.06, visibility: 0.98 };
    base[28] = { x: 0.86, y: 0.8, z: 0.06, visibility: 0.98 };
  } else if (sportId === "mekik") {
    const lift = 0.14 * ((s + 1) / 2);
    base[0] = { x: 0.36 + lift * 0.9, y: 0.64 - lift * 1.4, z: 0, visibility: 0.98 };
    base[11] = { x: 0.4 + lift * 0.7, y: 0.68 - lift, z: -0.07, visibility: 0.98 };
    base[12] = { x: 0.4 + lift * 0.7, y: 0.68 - lift, z: 0.07, visibility: 0.98 };
    base[13] = { x: 0.48 + lift * 0.5, y: 0.62 - lift * 0.8, z: -0.1, visibility: 0.98 };
    base[14] = { x: 0.48 + lift * 0.5, y: 0.62 - lift * 0.8, z: 0.1, visibility: 0.98 };
    base[15] = { x: 0.44 + lift * 0.7, y: 0.56 - lift, z: -0.09, visibility: 0.98 };
    base[16] = { x: 0.44 + lift * 0.7, y: 0.56 - lift, z: 0.09, visibility: 0.98 };
    base[23] = { x: 0.56, y: 0.76, z: -0.06, visibility: 0.98 };
    base[24] = { x: 0.56, y: 0.76, z: 0.06, visibility: 0.98 };
    base[25] = { x: 0.7, y: 0.58, z: -0.06, visibility: 0.98 };
    base[26] = { x: 0.7, y: 0.58, z: 0.06, visibility: 0.98 };
    base[27] = { x: 0.8, y: 0.78, z: -0.06, visibility: 0.98 };
    base[28] = { x: 0.8, y: 0.78, z: 0.06, visibility: 0.98 };
  } else {
    // Upright standing athlete (Basketbol / Tenis / Dart)
    const swing = (s + 1) / 2; // 0..1
    const kneeBend = 0.05 * Math.sin(phaseRad);
    base[0] = { x: 0.5 + j, y: 0.16 + kneeBend * 0.3, z: 0, visibility: 0.98 };
    base[11] = { x: 0.44, y: 0.29 + kneeBend * 0.3, z: -0.04, visibility: 0.98 };
    base[12] = { x: 0.56, y: 0.29 + kneeBend * 0.3, z: 0.04, visibility: 0.98 };
    base[13] = { x: 0.39, y: 0.41, z: -0.05, visibility: 0.98 };
    base[15] = { x: 0.38, y: 0.51, z: -0.06, visibility: 0.98 };

    // Active shooting / racket / dart right arm
    if (sportId === "tenis") {
      base[14] = { x: 0.63 + 0.06 * c, y: 0.32 - 0.08 * swing, z: -0.08, visibility: 0.98 };
      base[16] = { x: 0.7 + 0.08 * s, y: 0.24 - 0.1 * swing, z: -0.12, visibility: 0.98 };
    } else if (sportId === "dart") {
      base[14] = { x: 0.62, y: 0.3, z: -0.08, visibility: 0.98 };
      base[16] = { x: 0.61 + 0.11 * swing, y: 0.21 + 0.03 * c, z: -0.1, visibility: 0.98 };
    } else {
      // Basketbol shot
      base[14] = { x: 0.61, y: 0.33 - 0.11 * swing, z: -0.08, visibility: 0.98 };
      base[16] = { x: 0.61 + 0.03 * swing, y: 0.19 - 0.12 * swing, z: -0.12, visibility: 0.98 };
    }

    base[23] = { x: 0.46, y: 0.55 + kneeBend * 0.5, z: -0.02, visibility: 0.98 };
    base[24] = { x: 0.54, y: 0.55 + kneeBend * 0.5, z: 0.02, visibility: 0.98 };
    base[25] = { x: 0.45, y: 0.74 + kneeBend * 0.2, z: -0.06, visibility: 0.98 };
    base[26] = { x: 0.55, y: 0.74 + kneeBend * 0.2, z: -0.04, visibility: 0.98 };
    base[27] = { x: 0.45, y: 0.92, z: 0.0, visibility: 0.98 };
    base[28] = { x: 0.55, y: 0.92, z: 0.0, visibility: 0.98 };
  }
  return base;
}

export async function extractFramesFromVideoFile(
  file: File,
  onProgress?: (pct: number) => void
): Promise<FrameInput[]> {
  const landmarker = await getPoseLandmarker();
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.src = url;
  video.muted = true;
  video.playsInline = true;

  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error("Video dosyası okunamadı. Lütfen MP4 veya WebM yükleyin."));
  });

  const duration = Math.min(video.duration || 5, 18); // analyze up to 18s cleanly
  const sampleFps = 12;
  const totalSteps = Math.max(12, Math.floor(duration * sampleFps));
  const frames: FrameInput[] = [];
  let lastTs = -1;

  for (let i = 0; i < totalSteps; i++) {
    const tSec = (i / totalSteps) * duration;
    video.currentTime = tSec;
    await new Promise<void>((resolve) => {
      video.onseeked = () => resolve();
    });

    const tsMs = Math.max(lastTs + 10, Math.round(tSec * 1000));
    lastTs = tsMs;

    const result = landmarker.detectForVideo(video, tsMs);
    if (result.landmarks && result.landmarks.length > 0) {
      const lms: LandmarkPoint[] = result.landmarks[0].map((p) => ({
        x: p.x,
        y: p.y,
        z: p.z,
        visibility: p.visibility ?? 0.95,
      }));
      frames.push({ timestamp_ms: tsMs, landmarks: lms });
    }
    onProgress?.(Math.round(((i + 1) / totalSteps) * 100));
  }

  URL.revokeObjectURL(url);
  return frames;
}
