import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Pause, Play, RotateCcw } from "lucide-react";
import { POSE_CONNECTIONS } from "../lib/poseEngine";

interface Skeleton3DViewerProps {
  frames: number[][][];
  sportName: string;
}

export function Skeleton3DViewer({ frames, sportName }: Skeleton3DViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<0.25 | 0.5 | 1>(1);
  const [frameIdx, setFrameIdx] = useState(0);

  const safeFrames = useMemo(() => {
    if (frames && frames.length > 0) return frames;
    // Fallback neutral T-pose if session had angle-only input
    const tPose = Array.from({ length: 33 }, () => [0.5, 0.5, 0]);
    tPose[0] = [0.5, 0.18, 0];
    tPose[11] = [0.43, 0.3, 0];
    tPose[12] = [0.57, 0.3, 0];
    tPose[13] = [0.38, 0.42, -0.04];
    tPose[14] = [0.62, 0.42, -0.04];
    tPose[15] = [0.35, 0.54, -0.06];
    tPose[16] = [0.65, 0.54, -0.06];
    tPose[23] = [0.45, 0.55, 0];
    tPose[24] = [0.55, 0.55, 0];
    tPose[25] = [0.45, 0.74, -0.02];
    tPose[26] = [0.55, 0.74, -0.02];
    tPose[27] = [0.45, 0.92, 0];
    tPose[28] = [0.55, 0.92, 0];
    return [tPose];
  }, [frames]);

  const frameIdxRef = useRef(0);
  const playingRef = useRef(playing);
  const speedRef = useRef(speed);
  playingRef.current = playing;
  speedRef.current = speed;

  useEffect(() => {
    frameIdxRef.current = 0;
    setFrameIdx(0);
  }, [safeFrames]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const width = el.clientWidth || 500;
    const height = el.clientHeight || 340;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0c11);

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(0, 0.35, 2.35);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.innerHTML = "";
    el.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(0, 0.05, 0);

    // Studio grid floor & lighting
    const grid = new THREE.GridHelper(3, 12, 0x2f3540, 0x1c212b);
    grid.position.y = -0.95;
    scene.add(grid);

    const amb = new THREE.AmbientLight(0xffffff, 0.8);
    scene.add(amb);
    const dir = new THREE.DirectionalLight(0xd3fa3c, 1.1);
    dir.position.set(2, 4, 3);
    scene.add(dir);

    // Joint spheres (11..32 + 0)
    const jointGeo = new THREE.SphereGeometry(0.032, 14, 14);
    const headGeo = new THREE.SphereGeometry(0.085, 18, 18);
    const limeMat = new THREE.MeshStandardMaterial({ color: 0xd3fa3c, roughness: 0.3, metalness: 0.2 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f5f8, roughness: 0.4 });
    const boneMat = new THREE.MeshStandardMaterial({ color: 0x58cd78, roughness: 0.35 });

    const jointMeshes: Record<number, THREE.Mesh> = {};
    const trackedIndices = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];
    for (const idx of trackedIndices) {
      const isKey = idx === 13 || idx === 14 || idx === 25 || idx === 26;
      const mesh = new THREE.Mesh(
        idx === 0 ? headGeo : jointGeo,
        idx === 0 ? limeMat : isKey ? limeMat : whiteMat
      );
      scene.add(mesh);
      jointMeshes[idx] = mesh;
    }

    // Bone cylinders
    const boneGeo = new THREE.CylinderGeometry(0.016, 0.016, 1, 10);
    const boneMeshes = POSE_CONNECTIONS.map(() => {
      const m = new THREE.Mesh(boneGeo, boneMat);
      scene.add(m);
      return m;
    });

    const toVec = (pt: number[]) =>
      new THREE.Vector3((pt[0] - 0.5) * 1.8, (0.5 - pt[1]) * 1.8, -(pt[2] || 0) * 1.6);

    const upVec = new THREE.Vector3(0, 1, 0);

    const updatePose = (idx: number) => {
      const frame = safeFrames[idx % safeFrames.length];
      if (!frame) return;

      for (const jIdx of trackedIndices) {
        const pt = frame[jIdx];
        if (pt && jointMeshes[jIdx]) {
          jointMeshes[jIdx].position.copy(toVec(pt));
        }
      }

      POSE_CONNECTIONS.forEach(([aIdx, bIdx], cIdx) => {
        const aPt = frame[aIdx];
        const bPt = frame[bIdx];
        const mesh = boneMeshes[cIdx];
        if (!aPt || !bPt) {
          mesh.visible = false;
          return;
        }
        mesh.visible = true;
        const va = toVec(aPt);
        const vb = toVec(bPt);
        const dist = va.distanceTo(vb);
        if (dist < 0.005) {
          mesh.visible = false;
          return;
        }
        mesh.position.copy(va).add(vb).multiplyScalar(0.5);
        mesh.scale.set(1, dist, 1);
        const dirVec = new THREE.Vector3().subVectors(vb, va).normalize();
        mesh.quaternion.setFromUnitVectors(upVec, dirVec);
      });
    };

    updatePose(0);

    let rafId = 0;
    let lastAdvance = performance.now();

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      if (playingRef.current && safeFrames.length > 1) {
        const intervalMs = 45 / speedRef.current;
        if (now - lastAdvance >= intervalMs) {
          lastAdvance = now;
          const next = (frameIdxRef.current + 1) % safeFrames.length;
          frameIdxRef.current = next;
          setFrameIdx(next);
          updatePose(next);
        }
      } else {
        updatePose(frameIdxRef.current);
      }
      controls.update();
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(animate);

    const handleResize = () => {
      if (!el) return;
      const w = el.clientWidth || 500;
      const h = el.clientHeight || 340;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", handleResize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", handleResize);
      controls.dispose();
      renderer.dispose();
    };
  }, [safeFrames]);

  return (
    <div className="mizan-card overflow-hidden p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#d3fa3c]">
            THREE.JS 3 BOYUTLU İSKELET OYNATICISI
          </div>
          <h3 className="text-base font-bold text-[#f4f5f8]">
            {sportName} · Her Açıdan İnceleme (Sürükleyerek Döndür)
          </h3>
        </div>
        <div className="flex items-center gap-1.5">
          {([0.25, 0.5, 1] as const).map((sp) => (
            <button
              key={sp}
              type="button"
              onClick={() => setSpeed(sp)}
              className={`rounded-full px-2.5 py-1 text-xs font-bold transition ${
                speed === sp
                  ? "bg-[#d3fa3c] text-[#131809]"
                  : "border border-[#2f3540] bg-[#1c212b] text-[#acb1bb]"
              }`}
            >
              {sp}x
            </button>
          ))}
        </div>
      </div>

      <div
        ref={containerRef}
        className="h-[310px] w-full overflow-hidden rounded-2xl border border-[#2f3540] bg-[#0a0c11]"
      />

      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          onClick={() => setPlaying((p) => !p)}
          className="btn-volt flex items-center gap-1.5 px-3.5 py-1.5 text-xs"
        >
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {playing ? "Durdur" : "Oynat"}
        </button>
        <button
          type="button"
          onClick={() => {
            frameIdxRef.current = 0;
            setFrameIdx(0);
          }}
          className="btn-ghost flex items-center gap-1 px-3 py-1.5 text-xs"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Başa Sar
        </button>
        <input
          type="range"
          min={0}
          max={Math.max(0, safeFrames.length - 1)}
          value={frameIdx}
          onChange={(e) => {
            const val = Number(e.target.value);
            setPlaying(false);
            frameIdxRef.current = val;
            setFrameIdx(val);
          }}
          className="flex-1 accent-[#d3fa3c]"
        />
        <span className="text-xs font-semibold text-[#acb1bb]">
          Kare {frameIdx + 1} / {safeFrames.length}
        </span>
      </div>
    </div>
  );
}
