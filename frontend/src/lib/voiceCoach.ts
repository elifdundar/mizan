// Turkish Web Speech API Coach & Voice Command Controller

let lastSpokenAt = 0;
let audioCtx: AudioContext | null = null;

export function playWarningBeep(volume = 0.6) {
  try {
    if (!audioCtx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(520, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(360, audioCtx.currentTime + 0.14);
    gain.gain.setValueAtTime(Math.max(0.02, volume * 0.25), audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.18);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.18);
  } catch {
    // ignore Web Audio block
  }
}

export function speakTurkish(text: string, enabled = true, volume = 0.85, force = false) {
  if (!enabled || !text || typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const now = Date.now();
  if (!force && now - lastSpokenAt < 1800) return;
  lastSpokenAt = now;

  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "tr-TR";
    utter.volume = Math.max(0, Math.min(1, volume));
    utter.rate = 1.03;
    const voices = window.speechSynthesis.getVoices();
    const trVoice = voices.find((v) => v.lang.toLowerCase().startsWith("tr"));
    if (trVoice) {
      utter.voice = trVoice;
    }
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speech errors
  }
}

export type VoiceCommandAction = "start" | "pause" | "resume" | "finish" | "rep_count";

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function createVoiceCommandListener(
  onTranscript: (text: string, matched?: VoiceCommandAction) => void,
  onStatusChange?: (listening: boolean, error?: string) => void
) {
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
  if (!Rec) {
    return {
      supported: false,
      start: () => onStatusChange?.(false, "Tarayıcı sesli komut tanımayı desteklemiyor."),
      stop: () => onStatusChange?.(false),
    };
  }

  let recognition: SpeechRecognitionInstance | null = null;
  let shouldRun = false;

  const parseCommand = (raw: string): VoiceCommandAction | undefined => {
    const t = raw.toLowerCase().trim();
    if (t.includes("başla") || t.includes("basla")) return "start";
    if (t.includes("devam")) return "resume";
    if (t.includes("dur") || t.includes("bekle")) return "pause";
    if (t.includes("bitir") || t.includes("rapor")) return "finish";
    if (t.includes("kaç tekrar") || t.includes("kac tekrar") || t.includes("tekrar")) return "rep_count";
    return undefined;
  };

  const start = () => {
    if (shouldRun) return;
    shouldRun = true;
    recognition = new Rec();
    recognition.lang = "tr-TR";
    recognition.continuous = true;
    recognition.interimResults = false;

    recognition.onresult = (event) => {
      const last = event.results[event.results.length - 1];
      if (last && last[0]) {
        const transcript = last[0].transcript;
        onTranscript(transcript, parseCommand(transcript));
      }
    };
    recognition.onerror = (ev) => {
      if (ev.error === "not-allowed") {
        shouldRun = false;
        onStatusChange?.(false, "Mikrofon izni verilmedi.");
      }
    };
    recognition.onend = () => {
      if (shouldRun) {
        try {
          recognition?.start();
        } catch {
          shouldRun = false;
          onStatusChange?.(false);
        }
      } else {
        onStatusChange?.(false);
      }
    };

    try {
      recognition.start();
      onStatusChange?.(true);
    } catch {
      shouldRun = false;
      onStatusChange?.(false, "Ses tanıma başlatılamadı.");
    }
  };

  const stop = () => {
    shouldRun = false;
    try {
      recognition?.stop();
    } catch {
      // ignore
    }
    onStatusChange?.(false);
  };

  return { supported: true, start, stop };
}
