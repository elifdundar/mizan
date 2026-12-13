from typing import Any
from .config import SPORTS_CONFIG


def evaluate_live_step(
    sport_id: str,
    state: str,
    rep_count: int,
    angles: dict[str, float],
    hip_drop_ratio: float | None = None,
) -> dict[str, Any]:
    """
    Real-time Turkish Live Form Coach & rep counter state machine for:
    - sinav (Push-up: elbow flexion + body alignment)
    - mekik (Sit-up / Crunch: torso flexion + knee stability)
    - plank (Static hold: hip line + elbow 89 deg)
    - basketbol / tenis / dart (Dynamic rep tracking)
    """
    if sport_id not in SPORTS_CONFIG:
        return {
            "state": state,
            "rep_count": rep_count,
            "rep_incremented": False,
            "form_ok": False,
            "severity": "error",
            "cue_text": "Tanımsız spor branşı.",
            "voice_cue": None,
            "deviations": [],
        }

    cfg = SPORTS_CONFIG[sport_id]
    targets = cfg["targets"]
    deviations: list[dict[str, Any]] = []

    for key, meta in targets.items():
        if key not in angles:
            continue
        val = float(angles[key])
        diff = val - meta["ideal"]
        if abs(diff) > meta["tolerance"]:
            deviations.append({
                "joint": key,
                "label": meta["label"],
                "measured": round(val, 1),
                "ideal": meta["ideal"],
                "diff": round(diff, 1),
            })

    new_state = state
    new_rep = rep_count
    rep_incremented = False
    voice_cue: str | None = None
    cue_text = "Form ideal aralıkta, devam et."
    severity = "good"
    form_ok = True

    dirsek = float(angles.get("dirsek", 160.0))
    govde = float(angles.get("govde", 180.0))
    omuz = float(angles.get("omuz", 120.0))

    if sport_id == "sinav":
        # Check torso alignment (hip sag / pike) first
        if govde < 158.0 or (hip_drop_ratio is not None and hip_drop_ratio > 0.14):
            form_ok = False
            severity = "error"
            cue_text = "Belini düşürme, gövdeni düz çizgide tut!"
            voice_cue = "Kalçanı sık, belini düşürme"
        elif state in ("IDLE", "UP") and dirsek <= 110.0:
            new_state = "DOWN"
            if dirsek > 98.0:
                cue_text = "Biraz daha aşağı in (hedef dirsek ~90°)."
                severity = "warn"
            else:
                cue_text = "Harika iniş derinliği! Şimdi yukarı it."
        elif state == "DOWN" and dirsek >= 152.0:
            new_state = "UP"
            new_rep += 1
            rep_incremented = True
            cue_text = f"Şınav #{new_rep} tamamlandı!"
            voice_cue = f"{new_rep}"

    elif sport_id == "mekik":
        if state in ("IDLE", "DOWN") and govde <= 142.0:
            new_state = "UP"
            cue_text = "Güzel kalkış! Boynunu çekmeden karından sıkıştır."
        elif state == "UP" and govde >= 165.0:
            new_state = "DOWN"
            new_rep += 1
            rep_incremented = True
            cue_text = f"Mekik #{new_rep} tamamlandı!"
            voice_cue = f"{new_rep}"
        elif govde < 115.0:
            form_ok = False
            severity = "warn"
            cue_text = "Çok fazla öne kapanma, belini zorlama."
            voice_cue = "Boynunu çekme, kontrollü kalk"

    elif sport_id == "plank":
        if govde < 166.0:
            form_ok = False
            severity = "error"
            cue_text = "Kalça düştü veya yükseldi! Gövdeyi 180° düz tut."
            voice_cue = "Kalçanı kaldır, sırtını düzelt"
        elif abs(dirsek - 89.0) > 14.0:
            form_ok = False
            severity = "warn"
            cue_text = "Dirseklerini omuz hizasında 90° tut."
            voice_cue = "Dirsek açını doksan dereceye getir"
        else:
            cue_text = "Plank duruşu mükemmel, nefesini koru."

    elif sport_id == "basketbol":
        if state in ("IDLE", "READY") and dirsek <= 104.0 and omuz >= 95.0:
            new_state = "LOAD"
            cue_text = "Şut cebi hazır, yukarı doğru uzan!"
        elif state == "LOAD" and dirsek >= 145.0 and omuz >= 115.0:
            new_state = "READY"
            new_rep += 1
            rep_incremented = True
            if deviations:
                form_ok = False
                severity = "warn"
                d0 = deviations[0]
                cue_text = f"Şut #{new_rep} kaydedildi. Dikkat: {d0['label']} ({d0['measured']}°)."
                voice_cue = f"{d0['label']} açını düzelt"
            else:
                cue_text = f"Temiz şut #{new_rep}! Hedef açı bandındasın."
                voice_cue = f"{new_rep}. Harika şut"

    elif sport_id == "tenis":
        if state in ("IDLE", "READY") and omuz >= 145.0:
            new_state = "SWING"
            cue_text = "Vuruş açısı yakalandı, takip et!"
        elif state == "SWING" and omuz <= 125.0:
            new_state = "READY"
            new_rep += 1
            rep_incremented = True
            cue_text = f"Vuruş #{new_rep} tamamlandı."
            voice_cue = f"{new_rep}"

    elif sport_id == "dart":
        if state in ("IDLE", "AIM") and dirsek <= 96.0:
            new_state = "COCK"
            cue_text = "Dirsek sabit, atış için hazır!"
        elif state == "COCK" and dirsek >= 136.0:
            new_state = "AIM"
            new_rep += 1
            rep_incremented = True
            if abs(omuz - 150.0) > 14.0:
                form_ok = False
                severity = "warn"
                cue_text = f"Atış #{new_rep} — Omuz biraz hareket etti ({omuz:.0f}°)."
                voice_cue = "Omzunu sabit tut"
            else:
                cue_text = f"İstikrarlı dart atışı #{new_rep}!"
                voice_cue = f"{new_rep}"

    return {
        "state": new_state,
        "rep_count": new_rep,
        "rep_incremented": rep_incremented,
        "form_ok": form_ok,
        "severity": severity,
        "cue_text": cue_text,
        "voice_cue": voice_cue,
        "deviations": deviations,
    }
