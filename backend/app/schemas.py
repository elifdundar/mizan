from typing import Any, Literal
from pydantic import BaseModel, Field, field_validator
from .config import ALL_SPORT_IDS


class RegisterRequest(BaseModel):
    email: str = Field(..., min_length=4, max_length=255)
    full_name: str = Field(..., min_length=2, max_length=120)
    password: str = Field(..., min_length=6, max_length=128)
    interests: list[str] = Field(default_factory=lambda: list(ALL_SPORT_IDS))

    @field_validator("interests")
    @classmethod
    def validate_interests(cls, value: list[str]) -> list[str]:
        cleaned = [s for s in value if s in ALL_SPORT_IDS]
        if not cleaned:
            raise ValueError("En az bir branş veya egzersiz seçili kalmalıdır.")
        return list(dict.fromkeys(cleaned))


class LoginRequest(BaseModel):
    email: str
    password: str


class PreferencesUpdateRequest(BaseModel):
    interests: list[str]
    voice_enabled: bool = True
    voice_volume: float = Field(default=0.85, ge=0.0, le=1.0)

    @field_validator("interests")
    @classmethod
    def validate_interests(cls, value: list[str]) -> list[str]:
        cleaned = [s for s in value if s in ALL_SPORT_IDS]
        if not cleaned:
            raise ValueError("En az bir alan her zaman seçili kalmalıdır.")
        return list(dict.fromkeys(cleaned))


class AthleteCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    primary_sport: str = Field(default="basketbol")
    notes: str = Field(default="", max_length=500)


class LandmarkPoint(BaseModel):
    x: float
    y: float
    z: float = 0.0
    visibility: float = 1.0


class FrameInput(BaseModel):
    timestamp_ms: float = Field(..., ge=0.0)
    landmarks: list[LandmarkPoint] | None = None
    angles: dict[str, float] | None = None


class AnalyzeRequest(BaseModel):
    sport_id: str
    athlete_id: int | None = None
    source_type: Literal["camera", "video", "live_coach", "demo"] = "camera"
    filter_choice: Literal["one_euro", "butterworth", "moving_avg"] = "one_euro"
    duration_sec: int = Field(default=0, ge=0)
    sets_completed: int = Field(default=1, ge=1)
    reps_completed: int = Field(default=0, ge=0)
    frames: list[FrameInput]
    mark_as_reference: bool = False


class LiveStepRequest(BaseModel):
    sport_id: str
    state: str = "IDLE"
    rep_count: int = 0
    angles: dict[str, float]
    hip_drop_ratio: float | None = None
    timestamp_ms: float = 0.0


class LiveStepResponse(BaseModel):
    state: str
    rep_count: int
    rep_incremented: bool
    form_ok: bool
    severity: Literal["good", "warn", "error"]
    cue_text: str
    voice_cue: str | None
    deviations: list[dict[str, Any]]
