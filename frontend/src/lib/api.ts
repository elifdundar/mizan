import type {
  AnalysisSession,
  AthleteProfile,
  FrameInput,
  LiveStepResponse,
  SportConfig,
  SportId,
  UserProfile,
} from "../types";

const TOKEN_KEY = "mizan_jwt_token";

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, { ...options, headers });
  if (!res.ok) {
    let msg = `İstek başarısız (${res.status})`;
    try {
      const errJson = await res.json();
      if (errJson.detail) {
        msg = typeof errJson.detail === "string" ? errJson.detail : JSON.stringify(errJson.detail);
      }
    } catch {
      // ignore non-json error
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export async function ensureAuthenticated(): Promise<{ token: string; user: UserProfile }> {
  const existing = getStoredToken();
  if (existing) {
    try {
      const me = await apiFetch<{ user: UserProfile }>("/api/auth/me");
      return { token: existing, user: me.user };
    } catch {
      setStoredToken(null);
    }
  }
  const demo = await apiFetch<{ access_token: string; user: UserProfile }>("/api/auth/demo", {
    method: "POST",
  });
  setStoredToken(demo.access_token);
  return { token: demo.access_token, user: demo.user };
}

export async function loginAccount(email: string, password: string) {
  const res = await apiFetch<{ access_token: string; user: UserProfile }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  setStoredToken(res.access_token);
  return res.user;
}

export async function registerAccount(payload: {
  email: string;
  full_name: string;
  password: string;
  interests: SportId[];
}) {
  const res = await apiFetch<{ access_token: string; user: UserProfile }>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  setStoredToken(res.access_token);
  return res.user;
}

export async function loginDemo() {
  const res = await apiFetch<{ access_token: string; user: UserProfile }>("/api/auth/demo", {
    method: "POST",
  });
  setStoredToken(res.access_token);
  return res.user;
}

export async function fetchSports(): Promise<SportConfig[]> {
  const res = await apiFetch<{ sports: SportConfig[] }>("/api/sports");
  return res.sports;
}

export async function updatePreferences(payload: {
  interests: SportId[];
  voice_enabled: boolean;
  voice_volume: number;
}): Promise<UserProfile> {
  const res = await apiFetch<{ user: UserProfile }>("/api/preferences", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
  return res.user;
}

export async function fetchAthletes(): Promise<AthleteProfile[]> {
  const res = await apiFetch<{ athletes: AthleteProfile[] }>("/api/athletes");
  return res.athletes;
}

export async function createAthlete(payload: {
  name: string;
  primary_sport: SportId;
  notes?: string;
}): Promise<AthleteProfile> {
  const res = await apiFetch<{ athlete: AthleteProfile }>("/api/athletes", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return res.athlete;
}

export async function analyzeMovementSession(payload: {
  sport_id: SportId;
  athlete_id?: number | null;
  source_type: "camera" | "video" | "live_coach" | "demo";
  filter_choice: "one_euro" | "butterworth" | "moving_avg";
  duration_sec: number;
  sets_completed: number;
  reps_completed: number;
  frames: FrameInput[];
  mark_as_reference?: boolean;
}): Promise<AnalysisSession> {
  const res = await apiFetch<{ session: AnalysisSession }>("/api/analyze", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return res.session;
}

export async function sendLiveStep(payload: {
  sport_id: SportId;
  state: string;
  rep_count: number;
  angles: Record<string, number>;
  hip_drop_ratio?: number;
  timestamp_ms: number;
}): Promise<LiveStepResponse> {
  return apiFetch<LiveStepResponse>("/api/coach/live-step", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchSessions(sport_id?: SportId): Promise<AnalysisSession[]> {
  const q = sport_id ? `?sport_id=${encodeURIComponent(sport_id)}&limit=50` : "?limit=50";
  const res = await apiFetch<{ sessions: AnalysisSession[] }>(`/api/sessions${q}`);
  return res.sessions;
}

export async function fetchSessionById(id: number): Promise<AnalysisSession> {
  const res = await apiFetch<{ session: AnalysisSession }>(`/api/sessions/${id}`);
  return res.session;
}

export async function toggleReferenceSession(id: number): Promise<AnalysisSession> {
  const res = await apiFetch<{ session: AnalysisSession }>(`/api/sessions/${id}/reference`, {
    method: "PATCH",
  });
  return res.session;
}

export async function deleteSessionById(id: number): Promise<void> {
  await apiFetch(`/api/sessions/${id}`, { method: "DELETE" });
}

export async function downloadReportFile(sessionId: number, format: "pdf" | "csv"): Promise<void> {
  const token = getStoredToken();
  const res = await fetch(`/api/reports/${sessionId}/${format}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error("Rapor indirilemedi.");
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `mizan_rapor_${sessionId}.${format}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
