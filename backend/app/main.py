from contextlib import asynccontextmanager
import json
import os
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Query, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session

from .auth import (
    create_access_token,
    ensure_demo_user,
    get_current_user,
    hash_password,
    verify_password,
)
from .biomechanics import InvalidMovementDataError, analyze_movement
from .config import ALL_SPORT_IDS, SPORTS_CONFIG
from .database import Base, engine, get_db
from .exercise_engine import evaluate_live_step
from .models import AnalysisSession, Athlete, User
from .reports import generate_session_csv, generate_session_pdf
from .schemas import (
    AnalyzeRequest,
    AthleteCreateRequest,
    LiveStepRequest,
    LiveStepResponse,
    LoginRequest,
    PreferencesUpdateRequest,
    RegisterRequest,
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(
    title="MİZAN Biyomekanik Hareket Analizi API",
    description="33 nokta iskelet analizi, 1€/Butterworth/MA filtreleri, DTW karşılaştırma, kişiselleştirilmiş ML + SHAP açıklanabilirlik ve Türkçe koçluk.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _serialize_user(user: User) -> dict[str, Any]:
    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "role": user.role,
        "interests": json.loads(user.interests_json),
        "voice_enabled": user.voice_enabled,
        "voice_volume": user.voice_volume,
    }


def _serialize_session(s: AnalysisSession, include_heavy: bool = True) -> dict[str, Any]:
    data: dict[str, Any] = {
        "id": s.id,
        "athlete_id": s.athlete_id,
        "athlete_name": s.athlete.name if s.athlete else "Varsayılan Sporcu",
        "sport_id": s.sport_id,
        "source_type": s.source_type,
        "duration_sec": s.duration_sec,
        "sets_completed": s.sets_completed,
        "reps_completed": s.reps_completed,
        "uyum_skoru": s.uyum_skoru,
        "cozulme_riski": s.cozulme_riski,
        "dtw_distance": s.dtw_distance,
        "reference_type": s.reference_type,
        "filter_used": s.filter_used,
        "joint_averages": json.loads(s.joint_averages_json),
        "deviations": json.loads(s.deviations_json),
        "shap_contributions": json.loads(s.shap_contributions_json),
        "coaching_summary": s.coaching_summary,
        "coaching_actions": json.loads(s.coaching_actions_json),
        "is_personal_reference": s.is_personal_reference,
        "created_at": s.created_at.isoformat() if s.created_at else None,
    }
    if include_heavy:
        data["filter_comparison"] = json.loads(s.filter_comparison_json)
        data["shot_window"] = json.loads(s.shot_window_json)
        data["curves"] = json.loads(s.curves_json)
        data["landmarks_3d"] = json.loads(s.landmarks_3d_json)
    return data


def _get_owned_session(session_id: int, user: User, db: Session) -> AnalysisSession:
    session = db.query(AnalysisSession).filter(AnalysisSession.id == session_id).first()
    if session is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Analiz kaydı bulunamadı.")
    if session.owner_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bu analiz kaydına erişim yetkiniz yok.",
        )
    return session


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "mizan-api"}


@app.get("/api/sports")
def list_sports():
    return {"sports": list(SPORTS_CONFIG.values())}


@app.post("/api/auth/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    existing = db.query(User).filter(User.email == email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bu e-posta adresi zaten kayıtlı.",
        )
    user = User(
        email=email,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role="coach",
        interests_json=json.dumps(payload.interests),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    default_athlete = Athlete(
        owner_id=user.id,
        name=user.full_name,
        primary_sport=payload.interests[0],
        notes="Ana sporcu profili",
    )
    db.add(default_athlete)
    db.commit()

    token = create_access_token(user.id, user.email)
    return {"access_token": token, "token_type": "bearer", "user": _serialize_user(user)}


@app.post("/api/auth/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email).first()
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="E-posta veya şifre hatalı.",
        )
    token = create_access_token(user.id, user.email)
    return {"access_token": token, "token_type": "bearer", "user": _serialize_user(user)}


@app.post("/api/auth/demo")
def demo_login(db: Session = Depends(get_db)):
    user = ensure_demo_user(db)
    token = create_access_token(user.id, user.email)
    return {"access_token": token, "token_type": "bearer", "user": _serialize_user(user)}


@app.get("/api/auth/me")
def get_me(current_user: User = Depends(get_current_user)):
    return {"user": _serialize_user(current_user)}


@app.put("/api/preferences")
def update_preferences(
    payload: PreferencesUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    current_user.interests_json = json.dumps(payload.interests)
    current_user.voice_enabled = payload.voice_enabled
    current_user.voice_volume = payload.voice_volume
    db.commit()
    db.refresh(current_user)
    return {"user": _serialize_user(current_user)}


@app.get("/api/athletes")
def list_athletes(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.query(Athlete).filter(Athlete.owner_id == current_user.id).order_by(Athlete.id.asc()).all()
    return {
        "athletes": [
            {
                "id": a.id,
                "name": a.name,
                "primary_sport": a.primary_sport,
                "notes": a.notes,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in rows
        ]
    }


@app.post("/api/athletes", status_code=status.HTTP_201_CREATED)
def create_athlete(
    payload: AthleteCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.primary_sport not in ALL_SPORT_IDS:
        raise HTTPException(status_code=400, detail="Geçersiz branş seçimi.")
    athlete = Athlete(
        owner_id=current_user.id,
        name=payload.name.strip(),
        primary_sport=payload.primary_sport,
        notes=payload.notes.strip(),
    )
    db.add(athlete)
    db.commit()
    db.refresh(athlete)
    return {
        "athlete": {
            "id": athlete.id,
            "name": athlete.name,
            "primary_sport": athlete.primary_sport,
            "notes": athlete.notes,
        }
    }


@app.post("/api/coach/live-step", response_model=LiveStepResponse)
def live_coach_step(payload: LiveStepRequest):
    return evaluate_live_step(
        sport_id=payload.sport_id,
        state=payload.state,
        rep_count=payload.rep_count,
        angles=payload.angles,
        hip_drop_ratio=payload.hip_drop_ratio,
    )


@app.post("/api/analyze")
def analyze_endpoint(
    payload: AnalyzeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.sport_id not in SPORTS_CONFIG:
        raise HTTPException(status_code=400, detail="Desteklenmeyen spor branşı.")

    athlete_id = payload.athlete_id
    if athlete_id is not None:
        athlete = db.query(Athlete).filter(Athlete.id == athlete_id).first()
        if athlete is None or athlete.owner_id != current_user.id:
            raise HTTPException(status_code=403, detail="Seçilen sporcu profili size ait değil.")
    else:
        default_athlete = (
            db.query(Athlete)
            .filter(Athlete.owner_id == current_user.id)
            .order_by(Athlete.id.asc())
            .first()
        )
        if default_athlete:
            athlete_id = default_athlete.id

    # Check if user has personal reference sessions for this sport
    ref_query = db.query(AnalysisSession).filter(
        AnalysisSession.owner_id == current_user.id,
        AnalysisSession.sport_id == payload.sport_id,
        AnalysisSession.is_personal_reference.is_(True),
    )
    if athlete_id is not None:
        ref_query = ref_query.filter(AnalysisSession.athlete_id == athlete_id)
    personal_refs = ref_query.order_by(AnalysisSession.created_at.desc()).limit(3).all()

    personal_ref_curves: dict[str, list[float]] | None = None
    if personal_refs:
        agg: dict[str, list[list[float]]] = {}
        for ref in personal_refs:
            c = json.loads(ref.curves_json)
            for j_key, pts in c.items():
                agg.setdefault(j_key, []).append([float(pt["measured"]) for pt in pts])
        personal_ref_curves = {}
        for j_key, series_list in agg.items():
            length = len(series_list[0])
            personal_ref_curves[j_key] = [
                round(sum(s[i] for s in series_list) / len(series_list), 2)
                for i in range(length)
            ]

    # Fetch past sessions for personalized Ridge ML model
    past_sessions = (
        db.query(AnalysisSession)
        .filter(
            AnalysisSession.owner_id == current_user.id,
            AnalysisSession.sport_id == payload.sport_id,
        )
        .order_by(AnalysisSession.created_at.desc())
        .limit(30)
        .all()
    )
    history_rows = []
    for ps in past_sessions:
        avgs = json.loads(ps.joint_averages_json)
        history_rows.append({
            "deviations": {k: v["abs_diff"] for k, v in avgs.items()},
            "dtw_distance": ps.dtw_distance,
            "uyum_skoru": ps.uyum_skoru,
        })

    frames_dicts = [f.model_dump() for f in payload.frames]
    try:
        result = analyze_movement(
            sport_id=payload.sport_id,
            frames=frames_dicts,
            filter_choice=payload.filter_choice,
            personal_reference_curves=personal_ref_curves,
            history_rows=history_rows,
        )
    except InvalidMovementDataError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc

    session_row = AnalysisSession(
        owner_id=current_user.id,
        athlete_id=athlete_id,
        sport_id=payload.sport_id,
        source_type=payload.source_type,
        duration_sec=payload.duration_sec,
        sets_completed=payload.sets_completed,
        reps_completed=payload.reps_completed,
        uyum_skoru=result["uyum_skoru"],
        cozulme_riski=result["cozulme_riski"],
        dtw_distance=result["dtw_distance"],
        reference_type=result["reference_type"],
        filter_used=result["filter_used"],
        filter_comparison_json=json.dumps(result["filter_comparison"]),
        shot_window_json=json.dumps(result["shot_window"]),
        joint_averages_json=json.dumps(result["joint_averages"]),
        deviations_json=json.dumps(result["deviations"]),
        shap_contributions_json=json.dumps(result["shap_contributions"]),
        coaching_summary=result["coaching_summary"],
        coaching_actions_json=json.dumps(result["coaching_actions"]),
        curves_json=json.dumps(result["curves"]),
        landmarks_3d_json=json.dumps(result["landmarks_3d"]),
        is_personal_reference=payload.mark_as_reference,
    )
    db.add(session_row)
    db.commit()
    db.refresh(session_row)

    return {"session": _serialize_session(session_row, include_heavy=True)}


@app.get("/api/sessions")
def list_sessions(
    sport_id: str | None = Query(default=None),
    limit: int = Query(default=30, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(AnalysisSession).filter(AnalysisSession.owner_id == current_user.id)
    if sport_id:
        q = q.filter(AnalysisSession.sport_id == sport_id)
    rows = q.order_by(AnalysisSession.created_at.desc(), AnalysisSession.id.desc()).limit(limit).all()
    return {"sessions": [_serialize_session(s, include_heavy=False) for s in rows]}


@app.get("/api/sessions/{session_id}")
def get_session(
    session_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = _get_owned_session(session_id, current_user, db)
    return {"session": _serialize_session(row, include_heavy=True)}


@app.patch("/api/sessions/{session_id}/reference")
def toggle_personal_reference(
    session_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = _get_owned_session(session_id, current_user, db)
    row.is_personal_reference = not row.is_personal_reference
    db.commit()
    db.refresh(row)
    return {"session": _serialize_session(row, include_heavy=False)}


@app.delete("/api/sessions/{session_id}")
def delete_session(
    session_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = _get_owned_session(session_id, current_user, db)
    db.delete(row)
    db.commit()
    return {"deleted": True, "id": session_id}


@app.get("/api/reports/{session_id}/pdf")
def download_pdf_report(
    session_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = _get_owned_session(session_id, current_user, db)
    athlete_name = row.athlete.name if row.athlete else current_user.full_name
    pdf_bytes = generate_session_pdf(row, athlete_name)
    filename = f"mizan_{row.sport_id}_rapor_{row.id}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.get("/api/reports/{session_id}/csv")
def download_csv_report(
    session_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = _get_owned_session(session_id, current_user, db)
    csv_text = generate_session_csv(row)
    filename = f"mizan_{row.sport_id}_veri_{row.id}.csv"
    return Response(
        content=csv_text.encode("utf-8"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


def _resolve_frontend_dist() -> Path | None:
    candidates: list[Path] = []
    env_dist = os.getenv("MIZAN_FRONTEND_DIST")
    if env_dist:
        candidates.append(Path(env_dist))
    candidates.extend([
        Path(__file__).resolve().parent.parent / "static",
        Path(__file__).resolve().parent.parent.parent / "frontend" / "dist",
        Path("/app/backend/static"),
        Path("/app/frontend/dist"),
    ])
    for candidate in candidates:
        if candidate.exists() and (candidate / "index.html").is_file():
            return candidate
    return None


FRONTEND_DIST = _resolve_frontend_dist()
if FRONTEND_DIST is not None:
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")
    mediapipe_dir = FRONTEND_DIST / "mediapipe"
    if mediapipe_dir.exists():
        app.mount("/mediapipe", StaticFiles(directory=str(mediapipe_dir)), name="mediapipe")


def _serve_index_html() -> FileResponse:
    dist_dir = FRONTEND_DIST or _resolve_frontend_dist()
    if dist_dir is None:
        raise HTTPException(
            status_code=404,
            detail="Ön yüz derleme dosyaları (dist/index.html) bulunamadı.",
        )
    return FileResponse(str(dist_dir / "index.html"), media_type="text/html")


@app.get("/")
@app.get("/sistem")
@app.get("/kamera")
@app.get("/rapor")
@app.get("/ayarlar")
def serve_spa_routes():
    return _serve_index_html()


@app.get("/{full_path:path}")
def serve_spa(full_path: str):
    if full_path == "api" or full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="API endpoint bulunamadı.")
    dist_dir = FRONTEND_DIST or _resolve_frontend_dist()
    if dist_dir is None:
        raise HTTPException(
            status_code=404,
            detail="Ön yüz derleme dosyaları (dist/index.html) bulunamadı.",
        )
    target = (dist_dir / full_path).resolve()
    if full_path and target.is_file() and str(target).startswith(str(dist_dir.resolve())):
        return FileResponse(str(target))
    return FileResponse(str(dist_dir / "index.html"), media_type="text/html")
