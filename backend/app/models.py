from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime, ForeignKey, Text
from sqlalchemy.orm import relationship
from .database import Base


def utcnow():
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    full_name = Column(String(120), nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(32), default="coach", nullable=False)
    interests_json = Column(Text, default='["basketbol","tenis","dart","sinav","mekik","plank"]', nullable=False)
    voice_enabled = Column(Boolean, default=True, nullable=False)
    voice_volume = Column(Float, default=0.85, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    athletes = relationship("Athlete", back_populates="owner", cascade="all, delete-orphan")
    sessions = relationship("AnalysisSession", back_populates="owner", cascade="all, delete-orphan")


class Athlete(Base):
    __tablename__ = "athletes"

    id = Column(Integer, primary_key=True, index=True)
    owner_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    name = Column(String(120), nullable=False)
    primary_sport = Column(String(40), default="basketbol", nullable=False)
    notes = Column(Text, default="", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    owner = relationship("User", back_populates="athletes")
    sessions = relationship("AnalysisSession", back_populates="athlete")


class AnalysisSession(Base):
    __tablename__ = "analysis_sessions"

    id = Column(Integer, primary_key=True, index=True)
    owner_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    athlete_id = Column(Integer, ForeignKey("athletes.id"), nullable=True, index=True)
    sport_id = Column(String(40), nullable=False, index=True)
    source_type = Column(String(32), default="camera", nullable=False)
    duration_sec = Column(Integer, default=0, nullable=False)
    sets_completed = Column(Integer, default=1, nullable=False)
    reps_completed = Column(Integer, default=0, nullable=False)
    uyum_skoru = Column(Float, nullable=False)
    cozulme_riski = Column(Float, nullable=False)
    dtw_distance = Column(Float, default=0.0, nullable=False)
    reference_type = Column(String(32), default="standart", nullable=False)
    filter_used = Column(String(32), default="one_euro", nullable=False)
    filter_comparison_json = Column(Text, nullable=False)
    shot_window_json = Column(Text, nullable=False)
    joint_averages_json = Column(Text, nullable=False)
    deviations_json = Column(Text, nullable=False)
    shap_contributions_json = Column(Text, nullable=False)
    coaching_summary = Column(Text, nullable=False)
    coaching_actions_json = Column(Text, nullable=False)
    curves_json = Column(Text, nullable=False)
    landmarks_3d_json = Column(Text, default="[]", nullable=False)
    is_personal_reference = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    owner = relationship("User", back_populates="sessions")
    athlete = relationship("Athlete", back_populates="sessions")
