export type SportId = "basketbol" | "tenis" | "dart" | "sinav" | "mekik" | "plank";

export interface TargetAngleMeta {
  label: string;
  ideal: number;
  tolerance: number;
}

export interface SportConfig {
  id: SportId;
  name: string;
  category: string;
  short_tag: string;
  subtitle: string;
  action_noun: string;
  summary_line: string;
  description: string;
  duration_min: number;
  duration_label: string;
  sets: number;
  reps_per_set: number;
  set_label: string;
  target_region: string;
  difficulty: string;
  is_static_hold: boolean;
  primary_joint: string;
  targets: Record<string, TargetAngleMeta>;
  reference_curve?: Record<string, number[]>;
}

export interface UserProfile {
  id: number;
  email: string;
  full_name: string;
  role: string;
  interests: SportId[];
  voice_enabled: boolean;
  voice_volume: number;
}

export interface AthleteProfile {
  id: number;
  name: string;
  primary_sport: SportId;
  notes: string;
  created_at?: string;
}

export interface LandmarkPoint {
  x: number;
  y: number;
  z: number;
  visibility: number;
}

export interface FrameInput {
  timestamp_ms: number;
  landmarks?: LandmarkPoint[];
  angles?: Record<string, number>;
}

export interface JointAverage {
  key: string;
  label: string;
  measured: number;
  ideal: number;
  tolerance: number;
  signed_diff: number;
  abs_diff: number;
  in_band: boolean;
}

export interface ShapItem {
  key: string;
  label: string;
  share_pct: number;
  deviation: number;
}

export interface FilterMetric {
  name: string;
  jitter_reduction_pct: number;
  rmse_deg: number;
  lag_ms: number;
}

export interface CurvePoint {
  phase: number;
  reference: number;
  corridor_low: number;
  corridor_high: number;
  measured: number;
  raw: number;
}

export interface AnalysisSession {
  id: number;
  athlete_id: number | null;
  athlete_name: string;
  sport_id: SportId;
  source_type: "camera" | "video" | "live_coach" | "demo";
  duration_sec: number;
  sets_completed: number;
  reps_completed: number;
  uyum_skoru: number;
  cozulme_riski: number;
  dtw_distance: number;
  reference_type: "standart" | "kisisel";
  filter_used: "one_euro" | "butterworth" | "moving_avg";
  joint_averages: Record<string, JointAverage>;
  deviations: Array<{
    joint: string;
    label: string;
    measured: number;
    ideal: number;
    diff: number;
    tolerance: number;
  }>;
  shap_contributions: ShapItem[];
  coaching_summary: string;
  coaching_actions: string[];
  is_personal_reference: boolean;
  created_at: string;
  filter_comparison?: {
    metrics: Record<string, FilterMetric>;
    series: Record<string, number[]>;
  };
  shot_window?: {
    total_frames: number;
    start_frame: number;
    peak_frame: number;
    end_frame: number;
    duration_ms: number;
  };
  curves?: Record<string, CurvePoint[]>;
  landmarks_3d?: number[][][];
}

export interface LiveStepResponse {
  state: string;
  rep_count: number;
  rep_incremented: boolean;
  form_ok: boolean;
  severity: "good" | "warn" | "error";
  cue_text: string;
  voice_cue: string | null;
  deviations: Array<{
    joint: string;
    label: string;
    measured: number;
    ideal: number;
    diff: number;
  }>;
}
