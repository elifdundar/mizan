import math
import os
import sys
from pathlib import Path
import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

# Use isolated test SQLite DB
TEST_DB = BACKEND_DIR / "test_mizan.db"
os.environ["MIZAN_DATABASE_URL"] = f"sqlite:///{TEST_DB}"

from app.main import app  # noqa: E402
from app.database import Base, engine  # noqa: E402
from app.config import SPORTS_CONFIG  # noqa: E402


@pytest.fixture(scope="module", autouse=True)
def setup_db():
    if TEST_DB.exists():
        TEST_DB.unlink()
    Base.metadata.create_all(bind=engine)
    yield
    engine.dispose()
    if TEST_DB.exists():
        TEST_DB.unlink()


client = TestClient(app)


def _make_synthetic_frames(sport_id: str, n: int = 36, offset_dirsek: float = 0.0, static_only: bool = False):
    cfg = SPORTS_CONFIG[sport_id]
    ref = cfg["reference_curve"]
    frames = []
    for i in range(n):
        t_idx = int((i / max(n - 1, 1)) * 24)
        angles = {}
        for k, curve in ref.items():
            base = float(curve[0] if static_only else curve[t_idx])
            jitter = 0.0 if static_only else (1.5 * math.sin(i * 1.3))
            extra = offset_dirsek if k == "dirsek" and not static_only else 0.0
            angles[k] = round(base + jitter + extra, 2)
        frames.append({
            "timestamp_ms": float(i * 33.33),
            "angles": angles,
        })
    return frames


def _make_33_landmark_frames(n: int = 30):
    frames = []
    for i in range(n):
        lms = [{"x": 0.5, "y": 0.5, "z": 0.0, "visibility": 0.95} for _ in range(33)]
        # Right shoulder (12), elbow (14), wrist (16), hip (24), knee (26), ankle (28)
        elbow_lift = 0.14 * math.sin((i / max(n - 1, 1)) * math.pi)
        lms[12] = {"x": 0.45, "y": 0.35, "z": -0.05, "visibility": 0.98}
        lms[14] = {"x": 0.56, "y": 0.42 - elbow_lift, "z": -0.08, "visibility": 0.98}
        lms[16] = {"x": 0.62, "y": 0.28 - elbow_lift * 1.4, "z": -0.10, "visibility": 0.98}
        lms[24] = {"x": 0.46, "y": 0.60, "z": 0.0, "visibility": 0.98}
        lms[26] = {"x": 0.48, "y": 0.78, "z": -0.04, "visibility": 0.98}
        lms[28] = {"x": 0.47, "y": 0.95, "z": 0.0, "visibility": 0.98}
        frames.append({"timestamp_ms": float(i * 33.33), "landmarks": lms})
    return frames


def test_auth_ownership_and_preferences():
    # Register Coach A
    r1 = client.post("/api/auth/register", json={
        "email": "coach_a@mizan.test",
        "full_name": "Antrenör A",
        "password": "StrongPassword123",
        "interests": ["basketbol", "sinav"],
    })
    assert r1.status_code == 201
    token_a = r1.json()["access_token"]
    headers_a = {"Authorization": f"Bearer {token_a}"}

    # Register Coach B
    r2 = client.post("/api/auth/register", json={
        "email": "coach_b@mizan.test",
        "full_name": "Antrenör B",
        "password": "StrongPassword456",
        "interests": ["tenis"],
    })
    assert r2.status_code == 201
    token_b = r2.json()["access_token"]
    headers_b = {"Authorization": f"Bearer {token_b}"}

    # Coach A cannot set empty interests
    bad_pref = client.put("/api/preferences", headers=headers_a, json={"interests": [], "voice_enabled": True, "voice_volume": 0.8})
    assert bad_pref.status_code == 422

    # Coach A runs an analysis
    res_a = client.post("/api/analyze", headers=headers_a, json={
        "sport_id": "basketbol",
        "source_type": "video",
        "filter_choice": "one_euro",
        "duration_sec": 45,
        "sets_completed": 1,
        "reps_completed": 10,
        "frames": _make_33_landmark_frames(30),
    })
    assert res_a.status_code == 200
    sess_id = res_a.json()["session"]["id"]

    # Ownership check: Coach B cannot read Coach A's session or download PDF
    assert client.get(f"/api/sessions/{sess_id}", headers=headers_b).status_code == 403
    assert client.get(f"/api/reports/{sess_id}/pdf", headers=headers_b).status_code == 403


def test_three_sports_analysis_pdf_and_csv():
    demo = client.post("/api/auth/demo")
    assert demo.status_code == 200
    headers = {"Authorization": f"Bearer {demo.json()['access_token']}"}

    for sport_id, expected_noun in [("basketbol", "şut"), ("tenis", "servis"), ("dart", "atış")]:
        resp = client.post("/api/analyze", headers=headers, json={
            "sport_id": sport_id,
            "source_type": "camera",
            "filter_choice": "one_euro",
            "duration_sec": 30,
            "sets_completed": 2,
            "reps_completed": 8,
            "frames": _make_synthetic_frames(sport_id, n=36, offset_dirsek=18.0),
        })
        assert resp.status_code == 200
        sess = resp.json()["session"]
        assert 0.0 <= sess["uyum_skoru"] <= 100.0
        assert 0.0 <= sess["cozulme_riski"] <= 100.0
        assert expected_noun in sess["coaching_summary"].lower()
        assert set(sess["filter_comparison"]["metrics"].keys()) == {"one_euro", "butterworth", "moving_avg"}

        shap_sum = sum(item["share_pct"] for item in sess["shap_contributions"])
        assert abs(shap_sum - 100.0) <= 0.5 or shap_sum == 0.0

        # PDF & CSV generation check
        pdf_res = client.get(f"/api/reports/{sess['id']}/pdf", headers=headers)
        assert pdf_res.status_code == 200
        assert pdf_res.headers["content-type"].startswith("application/pdf")
        assert pdf_res.content.startswith(b"%PDF-")

        csv_res = client.get(f"/api/reports/{sess['id']}/csv", headers=headers)
        assert csv_res.status_code == 200
        assert "Faz_Yuzde" in csv_res.text


def test_personal_reference_and_ml_history():
    demo = client.post("/api/auth/demo")
    headers = {"Authorization": f"Bearer {demo.json()['access_token']}"}

    # Save 4 sessions and mark one as personal reference
    last_id = None
    for idx in range(4):
        r = client.post("/api/analyze", headers=headers, json={
            "sport_id": "basketbol",
            "source_type": "camera",
            "duration_sec": 20,
            "sets_completed": 1,
            "reps_completed": 5,
            "frames": _make_synthetic_frames("basketbol", n=32, offset_dirsek=idx * 4.0),
            "mark_as_reference": (idx == 0),
        })
        assert r.status_code == 200
        last_id = r.json()["session"]["id"]

    # Next session should use personal reference
    r_next = client.post("/api/analyze", headers=headers, json={
        "sport_id": "basketbol",
        "source_type": "camera",
        "duration_sec": 20,
        "sets_completed": 1,
        "reps_completed": 5,
        "frames": _make_synthetic_frames("basketbol", n=32, offset_dirsek=2.0),
    })
    assert r_next.status_code == 200
    assert r_next.json()["session"]["reference_type"] == "kisisel"
    assert last_id is not None


def test_faulty_data_protection():
    demo = client.post("/api/auth/demo")
    headers = {"Authorization": f"Bearer {demo.json()['access_token']}"}

    # Too short video (< 8 frames)
    r_short = client.post("/api/analyze", headers=headers, json={
        "sport_id": "basketbol",
        "frames": _make_synthetic_frames("basketbol", n=4),
    })
    assert r_short.status_code == 422

    # Static / no-movement video for dynamic sport
    r_static = client.post("/api/analyze", headers=headers, json={
        "sport_id": "basketbol",
        "frames": _make_synthetic_frames("basketbol", n=30, static_only=True),
    })
    assert r_static.status_code == 422


def test_exercise_live_form_coach_motor():
    # Sinav rep cycle + hip drop warning
    s1 = client.post("/api/coach/live-step", json={
        "sport_id": "sinav",
        "state": "UP",
        "rep_count": 0,
        "angles": {"dirsek": 88.0, "omuz": 96.0, "govde": 179.0, "diz": 174.0},
    }).json()
    assert s1["state"] == "DOWN"
    assert s1["form_ok"] is True

    s2 = client.post("/api/coach/live-step", json={
        "sport_id": "sinav",
        "state": s1["state"],
        "rep_count": s1["rep_count"],
        "angles": {"dirsek": 165.0, "omuz": 108.0, "govde": 179.0, "diz": 174.0},
    }).json()
    assert s2["rep_count"] == 1
    assert s2["rep_incremented"] is True

    # Sinav hip drop error
    s_bad = client.post("/api/coach/live-step", json={
        "sport_id": "sinav",
        "state": "DOWN",
        "rep_count": 1,
        "angles": {"dirsek": 95.0, "omuz": 99.0, "govde": 140.0, "diz": 170.0},
    }).json()
    assert s_bad["form_ok"] is False
    assert s_bad["severity"] == "error"

    # Mekik rep cycle
    m1 = client.post("/api/coach/live-step", json={
        "sport_id": "mekik",
        "state": "DOWN",
        "rep_count": 2,
        "angles": {"govde": 135.0, "diz": 60.0, "omuz": 80.0, "dirsek": 154.0},
    }).json()
    assert m1["state"] == "UP"

    m2 = client.post("/api/coach/live-step", json={
        "sport_id": "mekik",
        "state": m1["state"],
        "rep_count": m1["rep_count"],
        "angles": {"govde": 170.0, "diz": 60.0, "omuz": 76.0, "dirsek": 154.0},
    }).json()
    assert m2["rep_count"] == 3

    # Plank hip drop alert
    p_bad = client.post("/api/coach/live-step", json={
        "sport_id": "plank",
        "state": "IDLE",
        "rep_count": 0,
        "angles": {"dirsek": 89.0, "omuz": 99.0, "govde": 150.0, "diz": 174.0},
    }).json()
    assert p_bad["form_ok"] is False
    assert p_bad["voice_cue"] is not None


def test_spa_routes_return_index_html():
    assert client.get("/api/health").status_code == 200
    for route in ["/", "/sistem", "/rapor", "/kamera", "/ayarlar"]:
        res = client.get(route)
        assert res.status_code == 200
        assert "text/html" in res.headers["content-type"]
        assert "<!doctype html>" in res.text.lower()
