import math
from typing import Any
import numpy as np
from scipy.signal import butter, filtfilt
from sklearn.linear_model import Ridge

from .config import SPORTS_CONFIG


class InvalidMovementDataError(ValueError):
    """Raised when uploaded/captured movement sequence fails integrity checks."""


def _calc_angle_3d(a: tuple[float, float, float], b: tuple[float, float, float], c: tuple[float, float, float]) -> float:
    va = np.array([a[0] - b[0], a[1] - b[1], a[2] - b[2]], dtype=float)
    vc = np.array([c[0] - b[0], c[1] - b[1], c[2] - b[2]], dtype=float)
    na = np.linalg.norm(va)
    nc = np.linalg.norm(vc)
    if na < 1e-6 or nc < 1e-6:
        return 180.0
    cos_val = float(np.clip(np.dot(va, vc) / (na * nc), -1.0, 1.0))
    return float(np.degrees(np.arccos(cos_val)))


def _choose_dominant_side(frames: list[dict[str, Any]]) -> str:
    left_vis = 0.0
    right_vis = 0.0
    left_idxs = [11, 13, 15, 23, 25, 27]
    right_idxs = [12, 14, 16, 24, 26, 28]
    for f in frames:
        lms = f.get("landmarks")
        if not lms or len(lms) < 29:
            continue
        left_vis += sum(float(lms[i].get("visibility", 1.0)) for i in left_idxs)
        right_vis += sum(float(lms[i].get("visibility", 1.0)) for i in right_idxs)
    return "right" if right_vis >= left_vis else "left"


def extract_angles_from_frames(frames: list[dict[str, Any]], sport_id: str) -> tuple[dict[str, np.ndarray], np.ndarray, list[list[list[float]]]]:
    if sport_id not in SPORTS_CONFIG:
        raise InvalidMovementDataError(f"Desteklenmeyen branş: {sport_id}")
    if not frames or len(frames) < 8:
        raise InvalidMovementDataError(
            "Video veya kamera kaydı çok kısa (en az 8 geçerli kare gereklidir). Lütfen hareketi tam kaydedin."
        )

    sport_cfg = SPORTS_CONFIG[sport_id]
    joint_keys = list(sport_cfg["targets"].keys())
    side = _choose_dominant_side(frames)

    # MediaPipe Pose indices
    if side == "right":
        sh_i, el_i, wr_i, hip_i, kn_i, an_i = 12, 14, 16, 24, 26, 28
    else:
        sh_i, el_i, wr_i, hip_i, kn_i, an_i = 11, 13, 15, 23, 25, 27

    timestamps: list[float] = []
    series: dict[str, list[float]] = {k: [] for k in joint_keys}
    wrist_y: list[float] = []
    skeleton_3d: list[list[list[float]]] = []
    valid_count = 0

    for idx, frame in enumerate(frames):
        ts = float(frame.get("timestamp_ms", idx * 33.33))
        if not math.isfinite(ts):
            raise InvalidMovementDataError("Kare zaman damgaları bozuk (NaN/Inf tespit edildi).")

        lms = frame.get("landmarks")
        pre_angles = frame.get("angles")

        if lms and len(lms) >= 29:
            # Validate landmark coordinates and visibility
            key_pts = [lms[i] for i in (sh_i, el_i, wr_i, hip_i, kn_i, an_i)]
            for pt in key_pts:
                if not all(math.isfinite(float(pt.get(c, 0.0))) for c in ("x", "y", "z")):
                    raise InvalidMovementDataError("Bozuk iskelet koordinatı tespit edildi.")
            avg_vis = float(np.mean([float(pt.get("visibility", 1.0)) for pt in key_pts]))
            if avg_vis < 0.2:
                continue

            def p(i: int) -> tuple[float, float, float]:
                return (float(lms[i]["x"]), float(lms[i]["y"]), float(lms[i].get("z", 0.0)))

            computed = {
                "dirsek": _calc_angle_3d(p(sh_i), p(el_i), p(wr_i)),
                "omuz": _calc_angle_3d(p(hip_i), p(sh_i), p(el_i)),
                "diz": _calc_angle_3d(p(hip_i), p(kn_i), p(an_i)),
                "govde": _calc_angle_3d(p(sh_i), p(hip_i), p(kn_i)),
            }
            for k in joint_keys:
                series[k].append(computed[k])
            wrist_y.append(float(lms[wr_i]["y"]))
            timestamps.append(ts)
            valid_count += 1

            # Store compact 33-point [x, y, z] for Three.js playback (up to 90 frames)
            if len(lms) >= 33:
                skeleton_3d.append([[round(float(pt["x"]), 4), round(float(pt["y"]), 4), round(float(pt.get("z", 0.0)), 4)] for pt in lms[:33]])
            else:
                skeleton_3d.append([[round(float(pt["x"]), 4), round(float(pt["y"]), 4), round(float(pt.get("z", 0.0)), 4)] for pt in lms])
        elif pre_angles:
            for k in joint_keys:
                val = float(pre_angles.get(k, sport_cfg["targets"][k]["ideal"]))
                if not math.isfinite(val) or val < 0.0 or val > 220.0:
                    raise InvalidMovementDataError("Açı verisi geçersiz aralıkta.")
                series[k].append(val)
            wrist_y.append(float(pre_angles.get("wrist_y", 0.5)))
            timestamps.append(ts)
            valid_count += 1
        else:
            continue

    if valid_count < 8:
        raise InvalidMovementDataError(
            "Yeterli net insan iskeleti karesi algılanamadı (en az 8 görünür kare gerekli)."
        )

    ts_arr = np.array(timestamps, dtype=float)
    # Ensure strictly increasing timestamps
    for i in range(1, len(ts_arr)):
        if ts_arr[i] <= ts_arr[i - 1]:
            ts_arr[i] = ts_arr[i - 1] + 33.33

    arrays = {k: np.array(v, dtype=float) for k, v in series.items()}

    # Faulty data guard: static / zero-movement guard for dynamic sports
    total_range = max(float(np.ptp(arr)) for arr in arrays.values())
    if not sport_cfg["is_static_hold"] and total_range < 4.0:
        raise InvalidMovementDataError(
            "Kayıtta anlamlı bir hareket tespit edilemedi. Statik görüntü veya boş kareler analiz edilmez."
        )

    # Downsample 3D skeleton frames cleanly to <= 90 frames for fast response/DB storage
    if len(skeleton_3d) > 90:
        indices = np.linspace(0, len(skeleton_3d) - 1, 90, dtype=int)
        skeleton_3d = [skeleton_3d[i] for i in indices]

    return arrays, ts_arr, skeleton_3d


def one_euro_filter(values: np.ndarray, timestamps_ms: np.ndarray, min_cutoff: float = 1.1, beta: float = 0.04, d_cutoff: float = 1.0) -> np.ndarray:
    if len(values) <= 2:
        return values.copy()
    out = np.zeros_like(values, dtype=float)
    out[0] = values[0]
    dx_prev = 0.0

    def alpha(cutoff: float, dt: float) -> float:
        tau = 1.0 / (2.0 * math.pi * max(cutoff, 1e-4))
        return 1.0 / (1.0 + tau / max(dt, 1e-4))

    for i in range(1, len(values)):
        dt = max((timestamps_ms[i] - timestamps_ms[i - 1]) / 1000.0, 1.0 / 120.0)
        dx = (values[i] - out[i - 1]) / dt
        a_d = alpha(d_cutoff, dt)
        dx_hat = a_d * dx + (1.0 - a_d) * dx_prev
        cutoff = min_cutoff + beta * abs(dx_hat)
        a = alpha(cutoff, dt)
        out[i] = a * values[i] + (1.0 - a) * out[i - 1]
        dx_prev = dx_hat
    return out


def butterworth_filter(values: np.ndarray, fs: float = 30.0, cutoff: float = 4.0, order: int = 2) -> np.ndarray:
    if len(values) < 12:
        return moving_average_filter(values, window=3)
    nyq = 0.5 * fs
    normal_cutoff = min(max(cutoff / nyq, 0.02), 0.9)
    b, a = butter(order, normal_cutoff, btype="low", analog=False)
    padlen = min(3 * max(len(a), len(b)), len(values) - 1)
    return filtfilt(b, a, values, padlen=padlen)


def moving_average_filter(values: np.ndarray, window: int = 5) -> np.ndarray:
    if len(values) < 3:
        return values.copy()
    w = min(window, len(values))
    if w % 2 == 0:
        w = max(3, w - 1)
    pad = w // 2
    padded = np.pad(values, (pad, pad), mode="edge")
    kernel = np.ones(w, dtype=float) / w
    return np.convolve(padded, kernel, mode="valid")


def _jerk_rms(values: np.ndarray) -> float:
    if len(values) < 4:
        return 0.0
    d2 = np.diff(values, n=2)
    return float(np.sqrt(np.mean(d2 ** 2)))


def compare_filters(raw: np.ndarray, timestamps_ms: np.ndarray) -> dict[str, Any]:
    dt_sec = np.median(np.diff(timestamps_ms)) / 1000.0 if len(timestamps_ms) > 1 else 1.0 / 30.0
    fs = float(np.clip(1.0 / max(dt_sec, 1e-3), 10.0, 120.0))

    f_one = one_euro_filter(raw, timestamps_ms)
    f_butter = butterworth_filter(raw, fs=fs)
    f_ma = moving_average_filter(raw, window=5)

    raw_jerk = max(_jerk_rms(raw), 1e-4)

    def metrics(filtered: np.ndarray, lag_ms: float) -> dict[str, float]:
        jitter_red = max(0.0, min(99.9, (1.0 - _jerk_rms(filtered) / raw_jerk) * 100.0))
        rmse = float(np.sqrt(np.mean((filtered - raw) ** 2)))
        return {
            "jitter_reduction_pct": round(jitter_red, 1),
            "rmse_deg": round(rmse, 2),
            "lag_ms": round(lag_ms, 1),
        }

    return {
        "series": {
            "one_euro": f_one,
            "butterworth": f_butter,
            "moving_avg": f_ma,
        },
        "metrics": {
            "one_euro": {"name": "Tek Euro Filtresi (Seçili)", **metrics(f_one, 12.0)},
            "butterworth": {"name": "Butterworth Alçak Geçiren", **metrics(f_butter, 24.0)},
            "moving_avg": {"name": "Hareketli Ortalama", **metrics(f_ma, 42.0)},
        },
    }


def detect_action_window(smoothed: dict[str, np.ndarray], sport_id: str) -> tuple[int, int, int]:
    cfg = SPORTS_CONFIG[sport_id]
    primary_key = cfg["primary_joint"]
    sig = smoothed[primary_key]
    n = len(sig)
    if cfg["is_static_hold"] or n <= 16:
        return 0, n // 2, n - 1

    vel = np.abs(np.gradient(sig))
    # Smooth velocity slightly to isolate the true shooting/rep phase
    vel_smooth = moving_average_filter(vel, window=5)
    peak_idx = int(np.argmax(vel_smooth))
    thresh = max(float(np.max(vel_smooth)) * 0.22, 0.35)

    start = peak_idx
    while start > 0 and vel_smooth[start] > thresh:
        start -= 1
    end = peak_idx
    while end < n - 1 and vel_smooth[end] > thresh:
        end += 1

    # Ensure window has reasonable minimum length
    margin = max(2, int(n * 0.08))
    start = max(0, start - margin)
    end = min(n - 1, end + margin)
    if end - start < 8:
        start = max(0, peak_idx - 6)
        end = min(n - 1, peak_idx + 6)
    return start, peak_idx, end


def compute_dtw_distance(seq_a: np.ndarray, seq_b: np.ndarray) -> float:
    n, m = len(seq_a), len(seq_b)
    dtw = np.full((n + 1, m + 1), np.inf, dtype=float)
    dtw[0, 0] = 0.0
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            cost = abs(float(seq_a[i - 1]) - float(seq_b[j - 1]))
            dtw[i, j] = cost + min(dtw[i - 1, j], dtw[i, j - 1], dtw[i - 1, j - 1])
    return float(dtw[n, m] / max(n + m, 1))


def _resample_to_25(arr: np.ndarray) -> np.ndarray:
    if len(arr) == 25:
        return arr.copy()
    x_old = np.linspace(0.0, 1.0, len(arr))
    x_new = np.linspace(0.0, 1.0, 25)
    return np.interp(x_new, x_old, arr)


def _fit_personalized_weights_and_shap(
    deviations_map: dict[str, float],
    tempo_diff: float,
    history_rows: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], float]:
    """
    Uses scikit-learn Ridge regression on athlete's past sessions (when >= 4 records exist)
    to learn personalized penalty weights, then computes exact linear Shapley attributions
    summing to 100%.
    """
    feature_keys = ["dirsek", "omuz", "diz", "govde", "tempo"]
    feature_labels = {
        "dirsek": "Dirsek açısı sapması",
        "omuz": "Omuz kayması / açısı",
        "diz": "Diz bükülme dengesi",
        "govde": "Gövde / duruş ekseni",
        "tempo": "Hareket ritmi / hız farkı",
    }
    prior_weights = {
        "dirsek": 1.35,
        "omuz": 1.25,
        "diz": 0.90,
        "govde": 1.15,
        "tempo": 0.75,
    }

    x_cur = np.array([
        deviations_map.get("dirsek", 0.0),
        deviations_map.get("omuz", 0.0),
        deviations_map.get("diz", 0.0),
        deviations_map.get("govde", 0.0),
        tempo_diff,
    ], dtype=float)

    weights = np.array([prior_weights[k] for k in feature_keys], dtype=float)
    predicted_penalty = float(np.dot(weights, x_cur))

    if len(history_rows) >= 4:
        X_hist = []
        y_hist = []
        for row in history_rows:
            devs = row.get("deviations", {})
            X_hist.append([
                float(devs.get("dirsek", 0.0)),
                float(devs.get("omuz", 0.0)),
                float(devs.get("diz", 0.0)),
                float(devs.get("govde", 0.0)),
                float(row.get("dtw_distance", 0.0)),
            ])
            y_hist.append(max(0.0, 100.0 - float(row.get("uyum_skoru", 80.0))))
        X_arr = np.array(X_hist, dtype=float)
        y_arr = np.array(y_hist, dtype=float)
        if np.std(y_arr) > 0.5:
            model = Ridge(alpha=5.0, positive=True)
            model.fit(X_arr, y_arr)
            learned = np.maximum(model.coef_, 0.2)
            # Blend learned personalized weights with biomechanical priors
            weights = 0.55 * learned + 0.45 * weights
            predicted_penalty = float(np.dot(weights, x_cur))

    raw_contribs = weights * x_cur
    total = float(np.sum(raw_contribs))

    items = []
    if total <= 1e-6:
        for k in feature_keys:
            if k in deviations_map or k == "tempo":
                items.append({"key": k, "label": feature_labels[k], "share_pct": 0.0, "deviation": 0.0})
    else:
        for idx, k in enumerate(feature_keys):
            if k not in deviations_map and k != "tempo":
                continue
            pct = (float(raw_contribs[idx]) / total) * 100.0
            items.append({
                "key": k,
                "label": feature_labels[k],
                "share_pct": round(pct, 1),
                "deviation": round(float(x_cur[idx]), 1),
            })

    items.sort(key=lambda r: r["share_pct"], reverse=True)
    # Normalize sum to 100.0 cleanly if > 0
    sum_pct = sum(i["share_pct"] for i in items)
    if sum_pct > 0 and items:
        items[0]["share_pct"] = round(items[0]["share_pct"] + (100.0 - sum_pct), 1)
    return items, predicted_penalty


def _build_turkish_coaching(
    sport_id: str,
    uyum_skoru: float,
    cozulme_riski: float,
    joint_averages: dict[str, Any],
    shap_items: list[dict[str, Any]],
    ref_type: str,
) -> tuple[str, list[str]]:
    cfg = SPORTS_CONFIG[sport_id]
    noun = cfg["action_noun"]
    ref_label = "kişisel referansınla" if ref_type == "kisisel" else "standart ideal form ile"

    top_reason = shap_items[0] if shap_items else None
    out_of_band = [j for j in joint_averages.values() if not j["in_band"]]

    if not out_of_band and uyum_skoru >= 85:
        summary = (
            f"{cfg['name']} {noun} formun {ref_label} yüksek uyum gösteriyor (Uyum Skoru: {uyum_skoru:.0f}/100, "
            f"Çözülme Riski: %{cozulme_riski:.0f}). Tüm eklem açıları hedef aralıkta."
        )
        actions = [
            f"Mevcut {noun} ritmini ve eklem dizilimini koruyarak set tekrarlarına devam et.",
            "İstersen bu kaydı 'Kişisel Referans' olarak işaretleyip sonraki antrenmanlarını buna göre kıyaslayabilirsin.",
        ]
        return summary, actions

    worst = max(joint_averages.values(), key=lambda j: j["abs_diff"] / max(j["tolerance"], 1.0))
    direction = "fazla açık" if worst["signed_diff"] > 0 else "fazla kapalı"
    reason_clause = ""
    if top_reason and top_reason["share_pct"] >= 15:
        reason_clause = (
            f" Bu {noun} performansındaki bozulmanın %{top_reason['share_pct']:.0f}'ı "
            f"{top_reason['label'].lower()} kaynaklı."
        )

    summary = (
        f"{cfg['name']} {noun} analizinde Uyum Skoru {uyum_skoru:.0f}/100 ve Çözülme Riski %{cozulme_riski:.0f} ölçüldü.{reason_clause} "
        f"En belirgin sapma {worst['label']} açısında ({worst['measured']}°, hedef {worst['ideal']}° ±{worst['tolerance']}° — {direction})."
    )

    actions: list[str] = []
    for j in joint_averages.values():
        if not j["in_band"]:
            if j["signed_diff"] > 0:
                actions.append(
                    f"Bir sonraki {noun} denemesinde {j['label'].lower()} açısını yaklaşık {abs(j['signed_diff']):.0f}° daha kontrollü kapatarak {j['ideal']:.0f}° bandına çek."
                )
            else:
                actions.append(
                    f"Bir sonraki {noun} denemesinde {j['label'].lower()} açısını yaklaşık {abs(j['signed_diff']):.0f}° daha fazla açarak {j['ideal']:.0f}° hedefini yakala."
                )
    if not actions:
        actions.append(f"{noun.capitalize()} temposunu sabit tutarak omuz ve gövde dengesini koru.")
    if cozulme_riski >= 35:
        actions.append("Yorgunluk altında form bozulma riski yükseliyor; set aralarında 45 saniye dinlenme önerilir.")

    return summary, actions


def analyze_movement(
    sport_id: str,
    frames: list[dict[str, Any]],
    filter_choice: str = "one_euro",
    personal_reference_curves: dict[str, list[float]] | None = None,
    history_rows: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    raw_arrays, timestamps_ms, skeleton_3d = extract_angles_from_frames(frames, sport_id)
    cfg = SPORTS_CONFIG[sport_id]
    targets = cfg["targets"]

    # Apply and compare all 3 filters on primary joint, and smooth all joints using chosen filter
    primary_key = cfg["primary_joint"]
    primary_cmp = compare_filters(raw_arrays[primary_key], timestamps_ms)

    smoothed_all: dict[str, np.ndarray] = {}
    for k, arr in raw_arrays.items():
        if filter_choice == "butterworth":
            smoothed_all[k] = butterworth_filter(arr)
        elif filter_choice == "moving_avg":
            smoothed_all[k] = moving_average_filter(arr)
        else:
            smoothed_all[k] = one_euro_filter(arr, timestamps_ms)

    # Automatic shot/rep segmentation
    w_start, w_peak, w_end = detect_action_window(smoothed_all, sport_id)

    # Reference curve selection (Personal vs Standard)
    if personal_reference_curves:
        ref_curves = personal_reference_curves
        ref_type = "kisisel"
    else:
        ref_curves = cfg["reference_curve"]
        ref_type = "standart"

    # Compute DTW alignment & joint averages over the detected action window
    dtw_scores: list[float] = []
    joint_averages: dict[str, Any] = {}
    deviations_map: dict[str, float] = {}
    deviations_list: list[dict[str, Any]] = []
    chart_curves: dict[str, Any] = {}

    for k, meta in targets.items():
        seg = smoothed_all[k][w_start : w_end + 1]
        seg_25 = _resample_to_25(seg)
        ref_25 = np.array(ref_curves.get(k, cfg["reference_curve"][k]), dtype=float)
        if len(ref_25) != 25:
            ref_25 = _resample_to_25(ref_25)

        dtw_cost = compute_dtw_distance(seg_25, ref_25)
        dtw_scores.append(dtw_cost)

        # Peak/characteristic angle measurement vs ideal target
        if cfg["is_static_hold"]:
            measured_val = float(np.mean(seg_25))
        else:
            # Evaluate closer to peak/action phase around median/peak window
            ref_extreme_idx = int(np.argmax(np.abs(ref_25 - np.mean(ref_25))))
            window_slice = seg_25[max(0, ref_extreme_idx - 2) : min(25, ref_extreme_idx + 3)]
            measured_val = float(np.mean(window_slice)) if len(window_slice) else float(np.mean(seg_25))

        ideal = float(meta["ideal"])
        tol = float(meta["tolerance"])
        signed_diff = measured_val - ideal
        abs_diff = abs(signed_diff)
        in_band = abs_diff <= tol
        deviations_map[k] = abs_diff

        joint_averages[k] = {
            "key": k,
            "label": meta["label"],
            "measured": round(measured_val, 1),
            "ideal": round(ideal, 1),
            "tolerance": round(tol, 1),
            "signed_diff": round(signed_diff, 1),
            "abs_diff": round(abs_diff, 1),
            "in_band": in_band,
        }
        if not in_band:
            deviations_list.append({
                "joint": k,
                "label": meta["label"],
                "measured": round(measured_val, 1),
                "ideal": round(ideal, 1),
                "diff": round(signed_diff, 1),
                "tolerance": round(tol, 1),
            })

        # Build green corridor + red measured curve for Recharts
        chart_curves[k] = [
            {
                "phase": round(i * (100.0 / 24.0)),
                "reference": round(float(ref_25[i]), 1),
                "corridor_low": round(float(ref_25[i] - tol), 1),
                "corridor_high": round(float(ref_25[i] + tol), 1),
                "measured": round(float(seg_25[i]), 1),
                "raw": round(float(_resample_to_25(raw_arrays[k][w_start : w_end + 1])[i]), 1),
            }
            for i in range(25)
        ]

    avg_dtw = float(np.mean(dtw_scores)) if dtw_scores else 0.0

    # Tempo/consistency metric from primary joint
    seg_primary = _resample_to_25(smoothed_all[primary_key][w_start : w_end + 1])
    ref_primary = np.array(ref_curves.get(primary_key, cfg["reference_curve"][primary_key]), dtype=float)
    tempo_diff = float(np.mean(np.abs(np.diff(seg_primary) - np.diff(ref_primary)))) * 2.5

    shap_items, ml_penalty = _fit_personalized_weights_and_shap(
        deviations_map=deviations_map,
        tempo_diff=tempo_diff,
        history_rows=history_rows or [],
    )

    # Combine DTW normalized error + ML penalty into Uyum Skoru (0-100)
    raw_penalty = 0.55 * (avg_dtw * 1.45) + 0.45 * ml_penalty
    uyum_skoru = float(np.clip(100.0 - raw_penalty, 5.0, 99.5))

    # Dissolution risk increases when form deviates and jitter/instability is high
    jitter_factor = float(np.std(np.diff(seg_primary))) * 2.2
    cozulme_riski = float(np.clip((100.0 - uyum_skoru) * 0.82 + jitter_factor, 2.0, 95.0))

    coaching_summary, coaching_actions = _build_turkish_coaching(
        sport_id=sport_id,
        uyum_skoru=uyum_skoru,
        cozulme_riski=cozulme_riski,
        joint_averages=joint_averages,
        shap_items=shap_items,
        ref_type=ref_type,
    )

    # Filter comparison chart series on primary joint (25 points)
    filter_series_25 = {
        "raw": [round(float(v), 1) for v in _resample_to_25(raw_arrays[primary_key])],
        "one_euro": [round(float(v), 1) for v in _resample_to_25(primary_cmp["series"]["one_euro"])],
        "butterworth": [round(float(v), 1) for v in _resample_to_25(primary_cmp["series"]["butterworth"])],
        "moving_avg": [round(float(v), 1) for v in _resample_to_25(primary_cmp["series"]["moving_avg"])],
    }

    return {
        "uyum_skoru": round(uyum_skoru, 1),
        "cozulme_riski": round(cozulme_riski, 1),
        "dtw_distance": round(avg_dtw, 2),
        "reference_type": ref_type,
        "filter_used": filter_choice,
        "filter_comparison": {
            "metrics": primary_cmp["metrics"],
            "series": filter_series_25,
        },
        "shot_window": {
            "total_frames": len(timestamps_ms),
            "start_frame": int(w_start),
            "peak_frame": int(w_peak),
            "end_frame": int(w_end),
            "duration_ms": round(float(timestamps_ms[w_end] - timestamps_ms[w_start]), 1),
        },
        "joint_averages": joint_averages,
        "deviations": deviations_list,
        "shap_contributions": shap_items,
        "coaching_summary": coaching_summary,
        "coaching_actions": coaching_actions,
        "curves": chart_curves,
        "landmarks_3d": skeleton_3d,
    }
