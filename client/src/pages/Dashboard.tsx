import { useState, useEffect, useRef } from "react";
import { useUser, useUpdateUser } from "@/hooks/use-user";
import type { User } from "@shared/schema";
import { AccountBox, signOut } from "@/components/account";
import { syncNativeAlarms } from "@/lib/native-alarms";
import { MealList, mealRequest, refreshMeals, useMeals } from "@/components/meals";
import { type FeedPost, feedRequest, refreshPosts, shrinkImage, usePosts } from "@/components/feed-api";
import { PostMenu } from "@/components/post-menu";
import logoImg from "@assets/logo-full.png";
import {
  useGeneratePlan,
  useEnforceWorkout,
  useCompleteWorkout,
  useMotivateSkip,
  useGuideExercise,
  useIntegrateMusic,
  useScheduleReminder,
  useAnalyzePhoto,
  useSummarizeWorkout,
  useWorkoutSummaries,
} from "@/hooks/use-ai";
import { BrutalCard, BrutalButton, BrutalInput, Skeleton } from "@/components/brutal-ui";
import {
  Flame, Dumbbell, Utensils, Skull, Activity,
  Music, Clock, X, ChevronLeft, ChevronRight, Search,
  Timer, Bell, Play, Pause, RotateCcw, AlarmClock, Plus, Trash2,
  Zap, Star, TrendingUp, CheckCircle2, ChevronDown, ChevronUp,
  ClipboardList, Award, Trophy, ImagePlus, Film, X as XIcon,
  Heart, MessageCircle, Share2, Flame as FireIcon,
  ShoppingBag, UserRound, Watch, Bluetooth, ShieldCheck, Minus,
  Volume2, VolumeX, SkipBack, SkipForward, ListMusic, Disc3,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

const USER_ID = 1;
// Money features stay closed until billing is ready.
const SHOP_ENABLED = false;

const PLAN_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

type Tab = "feed" | "training" | "time" | "food" | "shop";
type AlarmItem = { id: string; time: string; label: string };

const ALARMS_STORAGE_KEY = "athlyt-alarms";
const CACHED_USER_STORAGE_KEY = "athlyt-user-cache";

type MusicTrack = {
  title: string;
  artist: string;
  src: string;
  color: string;
};

const MUSIC_TRACKS: MusicTrack[] = [
  {
    title: "Power Session 01",
    artist: "ATHLYT Training Audio",
    src: "/alarm1.mpeg",
    color: "from-cyan-400 to-blue-600",
  },
  {
    title: "Recovery Reset 02",
    artist: "ATHLYT Recovery Audio",
    src: "/alarm2.mpeg",
    color: "from-blue-500 to-purple-600",
  },
];

function playBeep() {
  try {
    const ctx = new AudioContext();
    [0, 0.25, 0.5].forEach(t => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.3, ctx.currentTime + t);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.18);
      osc.start(ctx.currentTime + t);
      osc.stop(ctx.currentTime + t + 0.18);
    });
  } catch {}
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function getLocalDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseSetsReps(raw: string): { sets: string; reps: string } {
  const m = (raw || "").match(/(\d+(?:-\d+)?)\s*sets?\s*of\s*(\d+(?:-\d+)?)/i);
  return m ? { sets: m[1], reps: m[2] } : { sets: "3", reps: "10-12" };
}

type ExType = "pull" | "push" | "legs" | "core";
function exType(name: string): ExType {
  const l = name.toLowerCase();
  if (/row|pull|curl|chin|face|bicep|lat/.test(l)) return "pull";
  if (/push|press|dip|fly|tricep|chest/.test(l)) return "push";
  if (/squat|lunge|calf|glute|bridge|dead|leg|hip/.test(l)) return "legs";
  return "core";
}

// ─── Stick Figure ─────────────────────────────────────────────────────────────

function PostureAnim({ type }: { type: ExType }) {
  const t = { duration: 1.2, repeat: Infinity, ease: "easeInOut" as const };
  const configs: Record<ExType, { leftArm: string[]; rightArm: string[]; bodyY: number[] }> = {
    pull:  { leftArm:  ["M100,95 L55,75",  "M100,95 L70,115", "M100,95 L55,75"],  rightArm: ["M100,95 L145,75",  "M100,95 L130,115", "M100,95 L145,75"],  bodyY: [0,0,0] },
    push:  { leftArm:  ["M100,95 L60,115", "M100,95 L58,88",  "M100,95 L60,115"], rightArm: ["M100,95 L140,115", "M100,95 L142,88",  "M100,95 L140,115"], bodyY: [0,-8,0] },
    legs:  { leftArm:  ["M100,95 L65,110", "M100,95 L65,110", "M100,95 L65,110"], rightArm: ["M100,95 L135,110", "M100,95 L135,110", "M100,95 L135,110"], bodyY: [0,12,0] },
    core:  { leftArm:  ["M100,95 L60,100", "M100,95 L65,82",  "M100,95 L60,100"], rightArm: ["M100,95 L140,100", "M100,95 L135,82",  "M100,95 L140,100"], bodyY: [0,0,0] },
  };
  const c = configs[type];

  return (
    <svg viewBox="0 0 200 230" className="w-full h-full" fill="none"
      stroke="hsl(var(--primary))" strokeWidth="5" strokeLinecap="round">
      <motion.circle cx="100" cy="40" r="22" animate={{ y: c.bodyY }} transition={t} />
      <motion.line x1="100" y1="62" x2="100" y2="145" animate={{ y: c.bodyY }} transition={t} />
      <motion.path animate={{ d: c.leftArm }} transition={t} />
      <motion.path animate={{ d: c.rightArm }} transition={t} />
      {type === "legs" ? (
        <>
          <motion.line x1="100" y1="145" x2="75" y2="200" animate={{ y: c.bodyY }} transition={t} />
          <motion.line x1="100" y1="145" x2="125" y2="200" animate={{ y: c.bodyY }} transition={t} />
        </>
      ) : (
        <>
          <line x1="100" y1="145" x2="75" y2="200" />
          <line x1="100" y1="145" x2="125" y2="200" />
        </>
      )}
    </svg>
  );
}

// ─── Workout Modal ────────────────────────────────────────────────────────────

function WorkoutModal({
  plan,
  day,
  onClose,
  onComplete,
  isCompleting,
}: {
  plan: any;
  day: string;
  onClose: () => void;
  onComplete: () => Promise<void>;
  isCompleting: boolean;
}) {
  const exercises: string[] = plan.exercises || [];
  const [idx, setIdx] = useState(0);
  const { sets, reps } = parseSetsReps(plan.sets_reps);
  const current = exercises[idx] || "";
  const type = exType(current);

  return (
    <motion.div
      initial={{ opacity: 0, y: "100%" }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: "100%" }}
      transition={{ duration: 0.32, ease: [0.32, 0.72, 0, 1] }}
      className="fixed inset-0 z-50 bg-background app-shell flex flex-col max-w-[430px] mx-auto"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b-2 border-border shrink-0">
        <div>
          <div className="text-[10px] font-semibold text-muted-foreground uppercase tracking-widest">{day} · {plan.focus} Day</div>
          <div className="font-display text-xl text-primary uppercase mt-0.5">
            {idx + 1} / {exercises.length}
          </div>
        </div>
        <button onClick={onClose} className="w-9 h-9 flex items-center justify-center border-2 border-border rounded-sm text-muted-foreground hover:text-primary hover:border-primary transition-colors">
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 flex flex-col items-center px-5 py-6 overflow-hidden">
        <AnimatePresence mode="wait">
          <motion.div
            key={idx}
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -30 }}
            transition={{ duration: 0.2 }}
            className="w-full text-center mb-4"
          >
            <div className="text-[10px] font-semibold text-muted-foreground uppercase tracking-widest mb-2">Exercise {idx + 1}</div>
            <div className="font-display text-3xl text-foreground uppercase leading-tight">{current}</div>
          </motion.div>
        </AnimatePresence>

        <AnimatePresence mode="wait">
          <motion.div
            key={`fig-${idx}`}
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.85 }}
            transition={{ duration: 0.2 }}
            className="w-40 h-40 my-2"
          >
            <PostureAnim type={type} />
          </motion.div>
        </AnimatePresence>

        <div className="w-full grid grid-cols-2 gap-3 mt-4">
          <div className="border-2 border-primary bg-primary/10 p-4 text-center rounded-sm">
            <div className="text-[10px] font-semibold text-muted-foreground uppercase tracking-widest mb-1">Sets</div>
            <div className="font-display text-5xl text-primary">{sets}</div>
          </div>
          <div className="border-2 border-border bg-card p-4 text-center rounded-sm">
            <div className="text-[10px] font-semibold text-muted-foreground uppercase tracking-widest mb-1">Reps</div>
            <div className="font-display text-5xl text-foreground">{reps}</div>
          </div>
        </div>

        {/* Dot indicators */}
        <div className="flex gap-2 mt-5">
          {exercises.map((_, i) => (
            <button key={i} onClick={() => setIdx(i)}
              className={`w-2 h-2 rounded-full transition-all ${i === idx ? "bg-primary w-5" : "bg-border"}`}
            />
          ))}
        </div>
      </div>

      {/* Navigation */}
      <div className="flex gap-3 px-5 pb-6 safe-bottom shrink-0">
        <button
          onClick={() => setIdx(i => Math.max(0, i - 1))}
          disabled={idx === 0}
          className="flex-1 border-2 border-border py-4 flex items-center justify-center gap-2 font-display text-sm text-muted-foreground uppercase disabled:opacity-25 hover:border-primary hover:text-primary transition-colors rounded-sm"
        >
          <ChevronLeft className="w-4 h-4" /> Prev
        </button>
          {idx < exercises.length - 1 ? (
          <button
            onClick={() => setIdx(i => i + 1)}
            className="flex-[2] border-2 border-primary bg-primary py-4 flex items-center justify-center gap-2 font-display text-sm text-white uppercase rounded-sm glow-blue"
          >
            Next <ChevronRight className="w-4 h-4" />
          </button>
        ) : (
          <button
              onClick={async () => {
                try {
                  await onComplete();
                  onClose();
                } catch {
                  // Keep the workout open so the user can retry if the request fails.
                }
              }}
              disabled={isCompleting}
            className="flex-[2] border-2 border-primary bg-primary py-4 flex items-center justify-center gap-2 font-display text-sm text-white uppercase rounded-sm glow-blue"
          >
              {isCompleting ? "Saving…" : "Complete ✓"}
          </button>
        )}
      </div>
    </motion.div>
  );
}

// ─── App Shell ────────────────────────────────────────────────────────────────

export default function Dashboard() {
  const { data: user, isLoading, isError, isFetching, refetch } = useUser(USER_ID);
  const [cachedUser, setCachedUser] = useState<User | null>(() => {
    try {
      return JSON.parse(localStorage.getItem(CACHED_USER_STORAGE_KEY) || "null") as User | null;
    } catch {
      return null;
    }
  });
  const currentUser = user ?? cachedUser;
  const [feedback,   setFeedback]   = useState<string | null>(null);
  const [activeTab,  setActiveTab]  = useState<Tab>("training");
  const [profileOpen, setProfileOpen] = useState(false);
  const [loggedOut, setLoggedOut] = useState(() => localStorage.getItem("athlyt-session") === "logged-out");
  const [musicTrackIndex, setMusicTrackIndex] = useState(() => {
    const stored = Number(localStorage.getItem("athlyt-music-track"));
    return Number.isInteger(stored) && stored >= 0 && stored < MUSIC_TRACKS.length ? stored : 0;
  });
  const [musicReady, setMusicReady] = useState(false);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [musicExpanded, setMusicExpanded] = useState(false);
  const [musicMuted, setMusicMuted] = useState(false);
  const [musicCurrentTime, setMusicCurrentTime] = useState(0);
  const [musicDuration, setMusicDuration] = useState(0);
  const [musicError, setMusicError] = useState<string | null>(null);
  const musicAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeMusicTrack = MUSIC_TRACKS[musicTrackIndex];

  // ── Global alarm state (lives here so it fires on any tab) ──────────────────
  const [alarms, setAlarms] = useState<AlarmItem[]>(() => {
    try { return JSON.parse(localStorage.getItem(ALARMS_STORAGE_KEY) || "[]"); } catch { return []; }
  });
  const [activeAlarm, setActiveAlarm] = useState<AlarmItem | null>(null);
  const firedRef      = useRef<Set<string>>(new Set());
  const alarmAudioRef = useRef<HTMLAudioElement | null>(null);

  // Both alarms and the last known profile are local-first so a disconnected
  // reload can still boot the app and trigger alarms.
  useEffect(() => {
    localStorage.setItem(ALARMS_STORAGE_KEY, JSON.stringify(alarms));
  }, [alarms]);

  const planDays = Object.keys((currentUser?.workoutPlan as object | null) ?? {}).join(",");
  useEffect(() => {
    const doneToday = currentUser?.lastWorkoutDate === new Date().toLocaleDateString("en-CA");
    syncNativeAlarms(alarms, planDays ? planDays.split(",") : [], doneToday)
      .catch(() => window.dispatchEvent(new Event("athlyt-alarm-error")));
  }, [alarms, planDays, currentUser?.lastWorkoutDate]);

  useEffect(() => {
    const warn = () => setFeedback("Alarms can’t ring in the background. Check ATHLYT’s notification settings.");
    window.addEventListener("athlyt-alarm-error", warn);
    return () => window.removeEventListener("athlyt-alarm-error", warn);
  }, []);

  useEffect(() => {
    if (user) {
      localStorage.setItem(CACHED_USER_STORAGE_KEY, JSON.stringify(user));
      setCachedUser(user);
    }
  }, [user]);

  useEffect(() => {
    localStorage.setItem("athlyt-music-track", String(musicTrackIndex));
  }, [musicTrackIndex]);

  // Keep the audio element owned by the app shell, not by the Training tab.
  // Switching tabs or collapsing the player must never stop an active session.
  useEffect(() => {
    if (!musicReady || !musicAudioRef.current) return;
    const audio = musicAudioRef.current;
    audio.src = activeMusicTrack.src;
    audio.load();
    setMusicCurrentTime(0);
    setMusicDuration(0);
    setMusicError(null);
  }, [activeMusicTrack.src, musicReady]);

  useEffect(() => {
    if (!musicReady || !musicAudioRef.current) return;
    musicAudioRef.current.muted = musicMuted;
  }, [musicMuted, musicReady]);

  useEffect(() => {
    if (!musicReady || !musicAudioRef.current) return;
    const audio = musicAudioRef.current;
    if (musicPlaying) {
      audio.play().catch(() => {
        setMusicPlaying(false);
        setMusicError("Tap play to resume audio.");
      });
    } else {
      audio.pause();
    }
  }, [musicPlaying, musicReady]);

  // Alarm checker — local-only, with visibility/focus checks for background
  // throttling. It does not require the network or an API response.
  useEffect(() => {
    const notify = async (alarm: AlarmItem) => {
      if (!("Notification" in window) || Notification.permission !== "granted") return;
      try {
        const registration = await navigator.serviceWorker?.getRegistration();
        if (registration) {
          await registration.showNotification(`ATHLYT · ${alarm.label}`, {
            body: `Workout alarm set for ${alarm.time}`,
            icon: "/favicon.png",
            tag: `athlyt-alarm-${alarm.id}`,
            requireInteraction: true,
          });
        } else {
          new Notification(`ATHLYT · ${alarm.label}`, {
            body: `Workout alarm set for ${alarm.time}`,
            icon: "/favicon.png",
            tag: `athlyt-alarm-${alarm.id}`,
          });
        }
      } catch {
        // The in-app alert and audio remain the primary alarm surface.
      }
    };

    const trigger = (alarm: AlarmItem) => {
      const today = new Date().toLocaleDateString("en-CA");
      const key = `${alarm.id}-${today}`;
      if (firedRef.current.has(key)) return;
      firedRef.current.add(key);
      setActiveAlarm(alarm);
      void notify(alarm);

      if (alarmAudioRef.current) {
        alarmAudioRef.current.pause();
        alarmAudioRef.current = null;
      }

      const tryPlay = (src: string, fallback?: () => void) => {
        const audio = new Audio(src);
        audio.loop = true;
        audio.play()
          .then(() => { alarmAudioRef.current = audio; })
          .catch(() => { fallback?.(); });
      };

      tryPlay("/alarm1.mpeg", () => tryPlay("/alarm2.mpeg"));
      if (navigator.vibrate) navigator.vibrate([600, 200, 600, 200, 600, 200, 600]);
    };

    const check = () => {
      const now = new Date();
      for (const alarm of alarms) {
        const [hours, minutes] = alarm.time.split(":").map(Number);
        const scheduled = new Date(now);
        scheduled.setHours(hours, minutes, 0, 0);
        const elapsed = now.getTime() - scheduled.getTime();
        // Allow a short catch-up window when the browser throttled the page.
        if (elapsed >= 0 && elapsed <= 5 * 60 * 1000) {
          trigger(alarm);
          break;
        }
      }
    };

    check();
    const id = setInterval(check, 10000);
    const onResume = () => check();
    window.addEventListener("focus", onResume);
    window.addEventListener("online", onResume);
    document.addEventListener("visibilitychange", onResume);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", onResume);
      window.removeEventListener("online", onResume);
      document.removeEventListener("visibilitychange", onResume);
    };
  }, [alarms]);

  const dismissAlarm = () => {
    if (alarmAudioRef.current) {
      alarmAudioRef.current.pause();
      alarmAudioRef.current.currentTime = 0;
      alarmAudioRef.current = null;
    }
    setActiveAlarm(null);
  };

  const handleLogout = () => {
    localStorage.setItem("athlyt-session", "logged-out");
    setProfileOpen(false);
    setLoggedOut(true);
  };

  const handleReturnToAthlyt = () => {
    localStorage.removeItem("athlyt-session");
    setLoggedOut(false);
  };

  const startMusic = (trackIndex = musicTrackIndex) => {
    setMusicTrackIndex(trackIndex);
    setMusicReady(true);
    setMusicPlaying(true);
    setMusicError(null);
  };

  const pauseMusic = () => {
    musicAudioRef.current?.pause();
    setMusicPlaying(false);
  };

  const stopMusic = () => {
    const audio = musicAudioRef.current;
    audio?.pause();
    if (audio) audio.currentTime = 0;
    setMusicCurrentTime(0);
    setMusicPlaying(false);
    setMusicReady(false);
    setMusicExpanded(false);
  };

  const toggleMusic = () => {
    if (musicPlaying) pauseMusic();
    else startMusic();
  };

  const changeMusicTrack = (direction: number) => {
    setMusicTrackIndex((current) => (current + direction + MUSIC_TRACKS.length) % MUSIC_TRACKS.length);
    setMusicReady(true);
    setMusicPlaying(true);
  };

  const seekMusic = (value: number) => {
    if (!musicAudioRef.current) return;
    musicAudioRef.current.currentTime = value;
    setMusicCurrentTime(value);
  };

  if (loggedOut) {
    return (
      <div className="w-full max-w-[430px] min-h-screen app-shell flex flex-col items-center justify-center px-6 py-10">
        <div className="w-full max-w-sm rounded-3xl border border-primary/25 bg-card p-6 text-center shadow-[0_20px_60px_hsl(220_50%_2%_/_0.4)]">
          <div className="mx-auto mb-5 w-fit rounded-xl bg-white px-3 py-2">
            <img src={logoImg} alt="ATHLYT" className="h-7 object-contain" />
          </div>
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-primary/40 bg-primary/10 text-primary">
            <UserRound className="h-6 w-6" />
          </div>
          <h1 className="mt-5 font-display text-2xl font-bold uppercase tracking-[0.08em] text-foreground">You’re signed out</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Your ATHLYT profile is closed on this device. Return when you’re ready to train.
          </p>
          <BrutalButton className="mt-6 w-full" onClick={handleReturnToAthlyt}>
            Return to ATHLYT
          </BrutalButton>
        </div>
      </div>
    );
  }

  if (isLoading && !currentUser) {
    return (
      <div className="w-full max-w-[430px] min-h-screen bg-background flex flex-col items-center justify-center p-8">
        <motion.img
          src={logoImg}
          alt="ATHLYT"
          className="w-32 object-contain bg-white p-3 rounded-xl"
          animate={{ opacity: [0.4, 1, 0.4], scale: [0.97, 1.03, 0.97] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
        />
        <div className="mt-8 w-full max-w-[280px] space-y-2">
          <Skeleton className="h-3 w-28 mx-auto" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </div>
    );
  }

  if (isError && !currentUser) {
    return (
      <div className="w-full max-w-[430px] min-h-screen app-shell flex items-center justify-center p-6">
        <div className="w-full rounded-2xl border border-destructive/30 bg-card p-6 text-center">
          <div className="font-display text-xl font-bold uppercase text-foreground">Profile couldn’t load</div>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            ATHLYT couldn’t reach your saved profile. Check your connection and try again.
          </p>
          <BrutalButton
            className="mt-5 w-full"
            variant="primary"
            disabled={isFetching}
            onClick={() => { void refetch(); }}
            data-testid="button-retry-profile"
          >
            {isFetching ? "Retrying…" : "Retry"}
          </BrutalButton>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="w-full max-w-[430px] min-h-screen app-shell flex items-center justify-center p-6">
        <div className="rounded-2xl border border-primary/30 bg-card p-6 text-center">
          <Bell className="mx-auto h-8 w-8 text-primary" />
          <div className="mt-3 font-display text-lg uppercase text-foreground">Offline alarm mode</div>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Your saved alarms work without a connection. Reconnect once to load the full ATHLYT profile.
          </p>
        </div>
      </div>
    );
  }

  const tabs: { id: Tab; label: string; icon: any }[] = [
    { id: "feed",     label: "Feed",    icon: Flame    },
    { id: "training", label: "Train",   icon: Dumbbell },
    { id: "time",     label: "Time",    icon: Timer    },
    { id: "food",     label: "Food",    icon: Utensils },
    ...(SHOP_ENABLED ? [{ id: "shop" as const, label: "Shop", icon: ShoppingBag }] : []),
  ];

  return (
    <div className="w-full max-w-[430px] min-h-screen flex flex-col app-shell">
      {/* ── Status Bar Area ── */}
      <div className="h-[env(safe-area-inset-top,0px)] bg-background shrink-0" />

      {/* ── Header ── */}
      <header className="border-b border-border px-4 py-3 flex items-center justify-between bg-background/90 backdrop-blur-sm shrink-0 sticky top-0 z-40">
        <div className="flex items-center gap-3">
          <div className="bg-white rounded-md px-2 py-1 flex items-center">
            <img src={logoImg} alt="ATHLYT" className="h-6 object-contain" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setProfileOpen(true)}
            className="w-7 h-7 rounded-full border border-border bg-muted flex items-center justify-center text-[10px] font-display font-bold text-foreground hover:border-primary transition-colors"
            aria-label="Open athlete profile"
            data-testid="button-open-profile"
          >
            {(currentUser.username || "A").slice(0, 1).toUpperCase()}
          </button>
          <div className="flex items-center gap-1 rounded-md bg-muted px-2 py-1 text-[10px] font-display font-bold text-foreground">
            <Flame className="text-primary w-3 h-3" />
            {currentUser.streak} d
          </div>
          <div className="rounded-md border border-primary/50 bg-primary/5 px-2 py-1 text-[9px] font-display font-bold uppercase tracking-wider text-primary">
            {currentUser.coachMode}
          </div>
        </div>
      </header>

      {/* ── Feedback Banner ── */}
      <AnimatePresence>
        {feedback && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="border-b border-primary/40 bg-primary/5 px-4 py-2.5 shrink-0 z-30"
          >
            <div className="flex items-start justify-between gap-3">
              <p className="font-display text-sm text-primary uppercase leading-snug flex-1">{feedback}</p>
              <button onClick={() => setFeedback(null)} className="text-muted-foreground shrink-0 mt-0.5">
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Scrollable Content ── */}
      <main className="flex-1 overflow-y-auto pb-24">
        <AnimatePresence mode="wait">
          {activeTab === "feed" && (
            <motion.div key="feed" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
              <FeedTab />
            </motion.div>
          )}
          {activeTab === "training" && (
            <motion.div key="training" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
              <TrainingTab
                user={currentUser}
                setFeedback={setFeedback}
                onStartMusic={startMusic}
                musicPlaying={musicPlaying}
                activeMusicTitle={activeMusicTrack.title}
              />
            </motion.div>
          )}
          {activeTab === "time" && (
            <motion.div key="time" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
              <TimeTab setFeedback={setFeedback} alarms={alarms} setAlarms={setAlarms} />
            </motion.div>
          )}
          {activeTab === "food" && (
            <motion.div key="food" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
              <FoodTab setFeedback={setFeedback} />
            </motion.div>
          )}
          {SHOP_ENABLED && activeTab === "shop" && (
            <motion.div key="shop" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
              <ShopTab />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {musicReady && (
        <PersistentMusicPlayer
          audioRef={musicAudioRef}
          track={activeMusicTrack}
          trackIndex={musicTrackIndex}
          isPlaying={musicPlaying}
          isMuted={musicMuted}
          isExpanded={musicExpanded}
          currentTime={musicCurrentTime}
          duration={musicDuration}
          error={musicError}
          onTogglePlay={toggleMusic}
          onStop={stopMusic}
          onPrevious={() => changeMusicTrack(-1)}
          onNext={() => changeMusicTrack(1)}
          onToggleMute={() => setMusicMuted((muted) => !muted)}
          onToggleExpanded={() => setMusicExpanded((expanded) => !expanded)}
          onSeek={seekMusic}
          onTimeUpdate={(time) => setMusicCurrentTime(time)}
          onLoadedMetadata={(duration) => setMusicDuration(duration)}
          onEnded={() => changeMusicTrack(1)}
          onError={() => {
            setMusicPlaying(false);
            setMusicError("This track could not be loaded.");
          }}
        />
      )}

      {/* ── Bottom Tab Bar ── */}
      <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] border-t border-border bg-card/95 backdrop-blur-sm z-40 safe-bottom">
        <div className="flex">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex-1 flex flex-col items-center justify-center py-2.5 gap-1 transition-colors relative ${
                  isActive ? "text-primary" : "text-muted-foreground"
                }`}
              >
                {isActive && (
                  <motion.div layoutId="tab-pill" className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-0.5 bg-primary rounded-b-full" />
                )}
                <Icon className={`w-4 h-4 transition-transform ${isActive ? "scale-110" : ""}`} />
                <span className="text-[9px] font-semibold uppercase tracking-wider">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <AnimatePresence>
        {profileOpen && (
          <ProfileSheet user={currentUser} onClose={() => setProfileOpen(false)} onLogout={handleLogout} />
        )}
      </AnimatePresence>

      {/* ── Global Alarm Alert (renders on any tab) ── */}
      <AnimatePresence>
        {activeAlarm && (
          <motion.div
            className="fixed inset-0 z-[70] flex flex-col items-center justify-center"
            style={{ background: "hsl(215,28%,5%)" }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          >
            {/* Pulsing ring */}
            <motion.div
              className="w-52 h-52 rounded-full border-4 border-primary flex items-center justify-center mb-8"
              animate={{ scale: [1, 1.06, 1], opacity: [0.8, 1, 0.8] }}
              transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut" }}
            >
              <motion.div
                className="w-40 h-40 rounded-full border-2 border-primary/40 flex items-center justify-center"
                animate={{ scale: [1, 1.08, 1] }}
                transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut", delay: 0.15 }}
              >
                <AlarmClock className="w-16 h-16 text-primary" />
              </motion.div>
            </motion.div>

            <div className="font-display text-6xl font-bold text-primary tabular-nums tracking-tight mb-2">
              {activeAlarm.time}
            </div>
            <div className="font-display text-xl uppercase tracking-widest text-foreground mb-1">
              {activeAlarm.label}
            </div>
            <div className="text-xs text-muted-foreground uppercase tracking-widest mb-12">
              Workout Alarm
            </div>

            <button
              onClick={dismissAlarm}
              data-testid="button-dismiss-alarm"
              className="px-12 py-5 bg-primary text-white font-display text-lg font-bold uppercase tracking-widest rounded-sm glow-blue active:scale-95 transition-transform"
            >
              Dismiss
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function PersistentMusicPlayer({
  audioRef,
  track,
  trackIndex,
  isPlaying,
  isMuted,
  isExpanded,
  currentTime,
  duration,
  error,
  onTogglePlay,
  onStop,
  onPrevious,
  onNext,
  onToggleMute,
  onToggleExpanded,
  onSeek,
  onTimeUpdate,
  onLoadedMetadata,
  onEnded,
  onError,
}: {
  audioRef: React.MutableRefObject<HTMLAudioElement | null>;
  track: MusicTrack;
  trackIndex: number;
  isPlaying: boolean;
  isMuted: boolean;
  isExpanded: boolean;
  currentTime: number;
  duration: number;
  error: string | null;
  onTogglePlay: () => void;
  onStop: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onToggleMute: () => void;
  onToggleExpanded: () => void;
  onSeek: (value: number) => void;
  onTimeUpdate: (time: number) => void;
  onLoadedMetadata: (duration: number) => void;
  onEnded: () => void;
  onError: () => void;
}) {
  const formatTime = (seconds: number) => {
    if (!Number.isFinite(seconds)) return "00:00";
    return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
  };

  return (
    <div className="pointer-events-none fixed bottom-[76px] left-1/2 z-50 w-full max-w-[430px] -translate-x-1/2 px-3">
      <audio
        ref={audioRef}
        preload="metadata"
        onTimeUpdate={(event) => onTimeUpdate(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) => onLoadedMetadata(event.currentTarget.duration)}
        onEnded={onEnded}
        onError={onError}
      />
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        className="pointer-events-auto overflow-hidden rounded-2xl border border-primary/40 bg-[#0b1523]/95 shadow-[0_12px_40px_hsl(220_50%_2%_/_0.58)] backdrop-blur-xl"
      >
        {isExpanded && (
          <div className="border-b border-white/10 bg-gradient-to-br from-[#102b44] to-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ListMusic className="h-4 w-4 text-primary" />
                <span className="font-display text-[10px] font-bold uppercase tracking-[0.18em] text-primary">Session queue</span>
              </div>
              <span className="text-[9px] uppercase tracking-widest text-muted-foreground">{trackIndex + 1} / {MUSIC_TRACKS.length}</span>
            </div>
            <div className="space-y-1.5">
              {MUSIC_TRACKS.map((queuedTrack, index) => (
                <button
                  key={queuedTrack.title}
                  onClick={() => {
                    if (index === trackIndex) return;
                    onNext();
                  }}
                  className={`flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
                    index === trackIndex ? "border-primary/50 bg-primary/10" : "border-transparent hover:border-border hover:bg-muted"
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${index === trackIndex && isPlaying ? "animate-pulse bg-primary" : "bg-muted-foreground/40"}`} />
                  <span className={`min-w-0 flex-1 truncate text-[10px] font-display font-bold uppercase ${index === trackIndex ? "text-primary" : "text-foreground"}`}>
                    {queuedTrack.title}
                  </span>
                  <span className="text-[9px] text-muted-foreground">{index === trackIndex ? "Playing" : "Queued"}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center gap-3 p-3">
          <div className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${track.color} shadow-[0_0_18px_hsl(188_100%_53%_/_0.22)]`}>
            <Disc3 className={`h-6 w-6 text-white ${isPlaying ? "animate-[spin_4s_linear_infinite]" : ""}`} />
            {isPlaying && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-white shadow-[0_0_8px_white]" />}
          </div>
          <button onClick={onToggleExpanded} className="min-w-0 flex-1 text-left" aria-label="Toggle music details">
            <div className="text-[9px] font-semibold uppercase tracking-[0.16em] text-primary">{isPlaying ? "Now playing" : "Music paused"}</div>
            <div className="mt-0.5 truncate font-display text-xs font-bold uppercase text-foreground">{track.title}</div>
            <div className="truncate text-[9px] text-muted-foreground">{error || track.artist}</div>
          </button>
          <button onClick={onPrevious} className="hidden text-muted-foreground transition-colors hover:text-primary sm:block" aria-label="Previous track">
            <SkipBack className="h-4 w-4" />
          </button>
          <button onClick={onTogglePlay} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-slate-950 shadow-[0_0_16px_hsl(188_100%_53%_/_0.35)] transition-transform active:scale-90" aria-label={isPlaying ? "Pause music" : "Play music"}>
            {isPlaying ? <Pause className="h-4 w-4 fill-current" /> : <Play className="ml-0.5 h-4 w-4 fill-current" />}
          </button>
          <button onClick={onNext} className="text-muted-foreground transition-colors hover:text-primary" aria-label="Next track">
            <SkipForward className="h-4 w-4" />
          </button>
          <button onClick={onStop} className="text-destructive/80 transition-colors hover:text-destructive" aria-label="Stop music">
            <X className="h-4 w-4" />
          </button>
        </div>

        {isExpanded && (
          <div className="border-t border-white/10 px-3 pb-3 pt-1">
            <div className="flex items-center gap-2 text-[9px] tabular-nums text-muted-foreground">
              <span>{formatTime(currentTime)}</span>
              <input
                type="range"
                min={0}
                max={duration || 0}
                step={0.1}
                value={Math.min(currentTime, duration || 0)}
                onChange={(event) => onSeek(Number(event.target.value))}
                disabled={!duration}
                className="h-1 min-w-0 flex-1 accent-cyan-400"
                aria-label="Seek music"
              />
              <span>{formatTime(duration)}</span>
              <button onClick={onToggleMute} className="ml-1 text-muted-foreground hover:text-primary" aria-label={isMuted ? "Unmute music" : "Mute music"}>
                {isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              </button>
            </div>
            <div className="mt-2 text-center text-[8px] uppercase tracking-[0.14em] text-muted-foreground">
              Music stays active across ATHLYT tabs · tap stop to end
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
}

// ─── Feed Tab ────────────────────────────────────────────────────────────────

type DailyMeal = { id: string; calories: number; protein: number; food: string; timestamp: string };

function FeedTab() {
  const { data: summaries = [], isLoading: summariesLoading } = useWorkoutSummaries();
  const [postOpen, setPostOpen] = useState(false);
  const [postText, setPostText] = useState("");
  const [media, setMedia] = useState<Array<{ type: "image" | "video"; file: File; preview: string }>>([]);
  const { data: posts = [] } = usePosts();
  const [postError, setPostError] = useState("");
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Combine and sort all feed items (posts + summaries)
  const allItems = [
    ...posts.map((p) => ({ ...p, type: "post" as const })),
    ...summaries.map((s) => ({ ...s, type: "summary" as const, createdAt: s.createdAt || s.date })),
  ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const ITEMS_PER_PAGE = 10;
  const displayedItems = allItems.slice(0, (page + 1) * ITEMS_PER_PAGE);

  // Infinite scroll
  useEffect(() => {
    const handleScroll = () => {
      if (!scrollContainerRef.current) return;
      const { scrollTop, scrollHeight, clientHeight } = scrollContainerRef.current;
      if (scrollHeight - scrollTop - clientHeight < 300 && hasMore && displayedItems.length < allItems.length) {
        setPage((p) => p + 1);
      }
    };

    const container = scrollContainerRef.current;
    container?.addEventListener("scroll", handleScroll);
    return () => container?.removeEventListener("scroll", handleScroll);
  }, [displayedItems.length, allItems.length, hasMore]);

  const shareAchievement = (summary: any) => {
    const text = `🔥 Just crushed a ${summary.focus} workout! ${summary.highlights?.[0] || "Building strength!"} #ATHLYT`;
    if (navigator.share) {
      navigator.share({ title: "ATHLYT Workout", text });
    } else {
      navigator.clipboard.writeText(text);
      alert("Copied to clipboard!");
    }
  };

  const handleMediaSelect = (e: React.ChangeEvent<HTMLInputElement>, type: "image" | "video") => {
    const files = e.currentTarget.files;
    if (!files) return;
    
    Array.from(files).forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        setMedia((prev) => [
          ...prev,
          { type, file, preview: reader.result as string }
        ]);
      };
      reader.readAsDataURL(file);
    });
  };

  const removeMedia = (idx: number) => {
    setMedia((prev) => prev.filter((_, i) => i !== idx));
  };

  const handlePost = async () => {
    if (!postText.trim() && media.length === 0) return;
    try {
      const images = await Promise.all(media.map((m) => shrinkImage(m.file)));
      await feedRequest("POST", "", { text: postText.trim(), images });
      setPostText("");
      setMedia([]);
      setPostOpen(false);
      setPostError("");
      await refreshPosts();
    } catch (err: any) {
      setPostError(err?.message || "Couldn’t post. Try again.");
    }
  };

  const showFeedSkeleton = summariesLoading && posts.length === 0;

  const toggleLike = (postId: number) => {
    feedRequest("POST", `/${postId}/like`).then(refreshPosts).catch(() => setPostError("Couldn’t save that like."));
  };

  const deletePost = (postId: number) => {
    feedRequest("DELETE", `/${postId}`).then(refreshPosts).catch(() => setPostError("Couldn’t delete that post."));
  };

  return (
    <div ref={scrollContainerRef} className="h-screen overflow-y-auto flex flex-col p-3 space-y-3">
      <div className="flex items-start justify-between gap-2 py-3 shrink-0">
        <div className="text-center flex-1">
          <Flame className="w-8 h-8 text-primary mx-auto mb-1.5" />
          <h2 className="font-display text-lg font-bold text-foreground uppercase tracking-widest">
            Achievements
          </h2>
          <p className="text-[10px] text-muted-foreground uppercase tracking-widest mt-1">
            Your recent wins
          </p>
        </div>
        <button
          onClick={() => setPostOpen(!postOpen)}
          data-testid="button-post-feed"
          className="shrink-0 bg-primary hover:bg-primary/90 text-white px-3 py-2 rounded-sm font-display text-xs font-bold uppercase tracking-widest transition-colors"
          title="Post to feed"
        >
          Post
        </button>
      </div>

      {/* Post composition overlay */}
      <AnimatePresence>
        {postOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="border-2 border-primary bg-primary/10 p-3 rounded-sm space-y-2"
          >
            <textarea
              value={postText}
              onChange={(e) => setPostText(e.target.value)}
              placeholder="Share your achievement..."
              data-testid="textarea-post-content"
              className="w-full bg-card border border-border p-2 rounded-sm text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary resize-none"
              rows={3}
            />
            {/* Media previews */}
            {media.length > 0 && (
              <div className="grid grid-cols-2 gap-2">
                {media.map((m, i) => (
                  <div key={i} className="relative group">
                    {m.type === "image" ? (
                      <img src={m.preview} alt={`Media ${i}`} className="w-full h-24 object-cover rounded-sm border border-border" />
                    ) : (
                      <video src={m.preview} className="w-full h-24 object-cover rounded-sm border border-border" />
                    )}
                    <button
                      onClick={() => removeMedia(i)}
                      className="absolute top-1 right-1 bg-black/50 hover:bg-black/70 text-white p-1 rounded-full transition-colors"
                      data-testid={`button-remove-media-${i}`}
                    >
                      <XIcon className="w-3 h-3" />
                    </button>
                    <div className="absolute bottom-1 left-1 text-[10px] font-bold uppercase bg-black/50 text-white px-2 py-1 rounded">
                      {m.type === "image" ? "📷" : "🎥"}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Media buttons and actions */}
            <div className="flex gap-2">
              <button
                onClick={() => imageInputRef.current?.click()}
                className="flex-1 border-2 border-border py-2 flex items-center justify-center gap-1 text-xs font-display font-bold uppercase rounded-sm hover:border-primary transition-colors"
                data-testid="button-add-image"
              >
                <ImagePlus className="w-3 h-3" /> Photo
              </button>
            </div>

            {/* Hidden file inputs */}
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => handleMediaSelect(e, "image")}
              className="hidden"
            />
            <input
              ref={videoInputRef}
              type="file"
              accept="video/*"
              multiple
              onChange={(e) => handleMediaSelect(e, "video")}
              className="hidden"
            />

            {/* Post/Cancel buttons */}
            <div className="flex gap-2">
              <button
                onClick={() => { setPostOpen(false); setPostText(""); setMedia([]); }}
                className="flex-1 border-2 border-border py-2 text-sm font-display font-bold uppercase rounded-sm hover:border-primary transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => { void handlePost(); }}
                disabled={!postText.trim() && media.length === 0}
                className="flex-1 border-2 border-primary bg-primary text-white py-2 text-sm font-display font-bold uppercase rounded-sm disabled:opacity-50 disabled:cursor-not-allowed hover:bg-primary/90 transition-colors glow-blue"
              >
                Post 🚀
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {postError && <div className="text-xs text-destructive">{postError}</div>}

      {showFeedSkeleton ? (
        <div className="space-y-3" aria-label="Loading feed">
          <Skeleton className="h-52 w-full rounded-xl" />
          <div className="rounded-xl border border-border bg-card p-3.5 space-y-2">
            <div className="flex items-center gap-2">
              <Skeleton className="h-7 w-7 rounded-full" />
              <div className="space-y-1 flex-1">
                <Skeleton className="h-2.5 w-28" />
                <Skeleton className="h-2 w-16" />
              </div>
            </div>
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-4/5" />
          </div>
        </div>
      ) : displayedItems.length === 0 ? (
        <div className="border-2 border-border bg-card/50 p-5 text-center rounded-sm">
          <Trophy className="w-8 h-8 text-muted-foreground mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">No posts or workouts yet — time to create!</p>
        </div>
      ) : (
        <div className="space-y-3">
          {displayedItems.map((item: any, i: number) => (
            item.type === "post" ? (
              // User post (Instagram-style)
              <motion.div
                key={`post-${item.id}`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
                className="border-b border-border pb-3 mb-3 last:mb-0"
              >
                {/* Header with username and time */}
                <div className="flex items-center justify-between mb-2 px-0">
                  <div className="flex items-center gap-1.5">
                    <div className="w-6 h-6 bg-primary rounded-full flex items-center justify-center text-white text-[10px] font-bold">
                      {String(item.username || "?")[0].toUpperCase()}
                    </div>
                    <div>
                      <div className="font-display text-xs font-bold text-foreground">{item.username}</div>
                      <div className="text-[9px] text-muted-foreground">
                        {new Date(item.createdAt).toLocaleDateString()}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Media - full width carousel or single */}
                {item.media && item.media.length > 0 && (
                  <div className="mb-2 -mx-3 rounded-sm overflow-hidden">
                    {item.media.length === 1 ? (
                      item.media[0].type === "image" ? (
                        <img src={item.media[0].preview} alt="Post media" className="w-full aspect-square object-cover" />
                      ) : (
                        <video src={item.media[0].preview} className="w-full aspect-square object-cover" controls />
                      )
                    ) : (
                      <div className="grid grid-cols-2 gap-0">
                        {item.media.map((m: any, j: number) => (
                          <div key={j} className="aspect-square overflow-hidden">
                            {m.type === "image" ? (
                              <img src={m.preview} alt={`Post media ${j}`} className="w-full h-full object-cover" />
                            ) : (
                              <video src={m.preview} className="w-full h-full object-cover" />
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Action buttons */}
                <div className="flex items-center gap-3 mb-2 px-0">
                  <button
                    onClick={() => toggleLike(item.id)}
                    data-testid={`button-like-post-${item.id}`}
                    className="transition-transform hover:scale-110"
                  >
                    <Heart
                      className={`w-4 h-4 ${item.liked ? "fill-red-500 text-red-500" : "text-foreground"}`}
                    />
                  </button>
                  {!item.mine && <PostMenu postId={item.id} onError={setPostError} />}
                  {item.mine && (
                    <button onClick={() => deletePost(item.id)} data-testid={`button-delete-post-${item.id}`} className="ml-auto text-[10px] uppercase text-destructive">
                      Delete
                    </button>
                  )}
                </div>

                {/* Likes and caption */}
                {item.likes > 0 && (
                  <div className="font-display text-[10px] font-bold text-foreground mb-1 px-0">
                    {item.likes} {item.likes === 1 ? "like" : "likes"}
                  </div>
                )}
                {item.text && (
                  <div className="text-xs text-foreground mb-1.5 px-0">
                    <span className="font-display font-bold mr-1">{item.username}</span>
                    {item.text}
                  </div>
                )}
              </motion.div>
            ) : (
              // Workout summary
              <motion.div
                    key={`summary-${item.id}`}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.05 }}
                  >
                    <BrutalCard accent>
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-display text-sm font-bold text-primary uppercase">
                              {item.focus}
                            </div>
                            <div className="text-[10px] text-muted-foreground">
                              {new Date(item.createdAt || Date.now()).toLocaleDateString()}
                            </div>
                          </div>
                          <div className="bg-primary/20 border border-primary px-2 py-0.5 rounded-sm">
                            <div className="font-display text-base font-bold text-primary">{item.score || "—"}</div>
                            <div className="text-[9px] text-primary uppercase">Score</div>
                          </div>
                        </div>

                        {item.highlights && item.highlights.length > 0 && (
                          <div className="space-y-0.5">
                            <div className="text-[9px] font-semibold text-muted-foreground uppercase tracking-widest">
                              Highlights
                            </div>
                            {item.highlights.map((h: string, j: number) => (
                              <div key={j} className="text-xs text-foreground flex items-start gap-1.5">
                                <Star className="w-2.5 h-2.5 text-primary shrink-0 mt-0.5" />
                                <span>{h}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {item.recommendations && item.recommendations.length > 0 && (
                          <div className="space-y-0.5 border-t border-border pt-1.5">
                            <div className="text-[9px] font-semibold text-muted-foreground uppercase tracking-widest">
                              Next Time
                            </div>
                            {item.recommendations.map((r: string, j: number) => (
                              <div key={j} className="text-xs text-muted-foreground flex items-start gap-1.5">
                                <ChevronRight className="w-2.5 h-2.5 shrink-0 mt-0.5" />
                                <span>{r}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        <button
                          onClick={() => shareAchievement(item)}
                          data-testid={`button-share-achievement-${item.id}`}
                          className="w-full border-2 border-primary py-1.5 text-xs font-display font-bold uppercase text-primary rounded-sm hover:bg-primary/10 transition-colors"
                        >
                          Share 🚀
                        </button>
                      </div>
                    </BrutalCard>
              </motion.div>
            )
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Training Tab ─────────────────────────────────────────────────────────────

function TrainingTab({
  user,
  setFeedback,
  onStartMusic,
  musicPlaying,
  activeMusicTitle,
}: {
  user: any;
  setFeedback: (s: string) => void;
  onStartMusic: (trackIndex?: number) => void;
  musicPlaying: boolean;
  activeMusicTitle: string;
}) {
  const [guideOpen,  setGuideOpen]  = useState(false);
  const [loggerOpen, setLoggerOpen] = useState(false);
  return (
    <div className="p-3 space-y-3">
      <WorkoutPlanCard user={user} setFeedback={setFeedback} />
      <EnforceCard user={user} setFeedback={setFeedback} />
      <ExcuseCard setFeedback={setFeedback} />
      <GuideCard onOpen={() => setGuideOpen(true)} />
      <MusicCard
        setFeedback={setFeedback}
        onStartMusic={onStartMusic}
        musicPlaying={musicPlaying}
        activeMusicTitle={activeMusicTitle}
      />

      {/* Log & Summarize trigger */}
      <BrutalCard>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="bg-primary/10 border-2 border-primary/30 rounded-sm p-1.5">
              <ClipboardList className="w-4 h-4 text-primary" />
            </div>
            <div>
              <div className="font-display text-xs font-bold uppercase tracking-widest text-foreground">Log Session</div>
              <div className="text-[9px] text-muted-foreground uppercase tracking-widest">Get AI insights</div>
            </div>
          </div>
          <BrutalButton
            size="sm"
            variant="primary"
            onClick={() => setLoggerOpen(true)}
            data-testid="button-open-logger"
          >
            <Zap className="w-3.5 h-3.5" /> Log
          </BrutalButton>
        </div>
      </BrutalCard>

      <SummaryHistory />

      <AnimatePresence>
        {guideOpen  && <GuideModal  onClose={() => setGuideOpen(false)} />}
        {loggerOpen && <WorkoutLoggerModal user={user} onClose={() => setLoggerOpen(false)} setFeedback={setFeedback} />}
      </AnimatePresence>
    </div>
  );
}

// ─── Workout Logger Modal ─────────────────────────────────────────────────────

type ExerciseEntry = { name: string; sets: number; reps: number; weight: string; notes: string };

function WorkoutLoggerModal({ user, onClose, setFeedback }: {
  user: any;
  onClose: () => void;
  setFeedback: (s: string) => void;
}) {
  const today = new Date().toLocaleDateString("en-US", { weekday: "long" });
  const plan   = (user.workoutPlan as Record<string, any> | null)?.[today];
  const defaultFocus = plan?.focus ?? "Push";
  const defaultExercises: ExerciseEntry[] = (plan?.exercises ?? ["Push-ups", "Tricep Dips", "Shoulder Press"]).map((n: string) => ({
    name: n, sets: 3, reps: 10, weight: "", notes: "",
  }));

  const [focus,       setFocus]       = useState(defaultFocus);
  const [entries,     setEntries]     = useState<ExerciseEntry[]>(defaultExercises);
  const [duration,    setDuration]    = useState("");
  const [energy,      setEnergy]      = useState(3);
  const [result,      setResult]      = useState<null | { score: number; insights: string; highlights: string[]; recommendations: string[] }>(null);
  const summarize = useSummarizeWorkout();

  const updateEntry = (i: number, field: keyof ExerciseEntry, value: string | number) =>
    setEntries(es => es.map((e, idx) => idx === i ? { ...e, [field]: value } : e));

  const addEntry = () =>
    setEntries(es => [...es, { name: "", sets: 3, reps: 10, weight: "", notes: "" }]);

  const removeEntry = (i: number) =>
    setEntries(es => es.filter((_, idx) => idx !== i));

  const handleSubmit = () => {
    const valid = entries.filter(e => e.name.trim());
    if (!valid.length) return;
    summarize.mutate(
      {
        userId:      USER_ID,
        focus,
        exercises:   valid.map(e => ({ name: e.name, sets: e.sets, reps: e.reps, weight: e.weight || undefined, notes: e.notes || undefined })),
        durationMins: duration ? Number(duration) : undefined,
        energyLevel:  energy,
      },
      {
        onSuccess: (d) => {
          setResult(d);
          setFeedback(`Session scored ${d.score}/100 — streak: ${d.streak} days.`);
        },
      }
    );
  };

  const scoreColor = (s: number) =>
    s >= 80 ? "text-green-400" : s >= 60 ? "text-primary" : s >= 40 ? "text-yellow-400" : "text-red-400";

  const scoreLabel = (s: number) =>
    s >= 80 ? "Elite" : s >= 60 ? "Solid" : s >= 40 ? "Good Start" : "Keep Going";

  return (
    <motion.div
      className="fixed inset-0 z-50 flex flex-col"
      initial={{ y: "100%" }}
      animate={{ y: 0 }}
      exit={{ y: "100%" }}
      transition={{ type: "spring", damping: 28, stiffness: 260 }}
    >
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />

      {/* Sheet */}
      <div className="relative mt-auto w-full max-w-[430px] mx-auto bg-background border-t-2 border-primary rounded-t-sm max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b-2 border-border shrink-0">
          <div>
            <div className="font-display text-base font-bold uppercase tracking-widest text-primary">Log Session</div>
            <div className="text-[10px] text-muted-foreground uppercase tracking-widest">{today} · {focus}</div>
          </div>
          <button onClick={onClose} className="p-2 text-muted-foreground hover:text-foreground transition-colors" data-testid="button-close-logger">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto custom-scrollbar flex-1 p-4 space-y-4">
          {!result ? (
            <>
              {/* Focus */}
              <div>
                <label className="block text-[10px] font-semibold text-muted-foreground uppercase tracking-widest mb-1.5">Focus</label>
                <div className="flex gap-2 flex-wrap">
                  {["Push", "Pull", "Legs", "Full Body", "Cardio"].map(f => (
                    <button
                      key={f}
                      onClick={() => setFocus(f)}
                      data-testid={`focus-${f}`}
                      className={`px-3 py-1.5 rounded-sm border-2 text-xs font-display font-bold uppercase tracking-wide transition-all
                        ${focus === f ? "border-primary bg-primary/20 text-primary" : "border-border text-muted-foreground hover:border-primary hover:text-primary"}`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              {/* Duration + Energy */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-semibold text-muted-foreground uppercase tracking-widest mb-1.5">Duration (min)</label>
                  <BrutalInput
                    type="number"
                    placeholder="45"
                    value={duration}
                    onChange={(e: any) => setDuration(e.target.value)}
                    data-testid="input-duration"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-muted-foreground uppercase tracking-widest mb-1.5">Energy Level</label>
                  <div className="flex gap-1.5 pt-1">
                    {[1, 2, 3, 4, 5].map(n => (
                      <button
                        key={n}
                        onClick={() => setEnergy(n)}
                        data-testid={`energy-${n}`}
                        className={`w-7 h-7 rounded-sm border-2 text-xs font-bold transition-all
                          ${energy === n ? "border-primary bg-primary text-white" : "border-border text-muted-foreground hover:border-primary"}`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Exercise List */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-widest">Exercises</label>
                  <button onClick={addEntry} className="flex items-center gap-1 text-[10px] font-bold text-primary hover:brightness-125 uppercase tracking-widest" data-testid="button-add-exercise">
                    <Plus className="w-3 h-3" /> Add
                  </button>
                </div>
                <div className="space-y-3">
                  {entries.map((e, i) => (
                    <div key={i} className="bg-muted border-2 border-border rounded-sm p-3 space-y-2" data-testid={`exercise-row-${i}`}>
                      <div className="flex gap-2 items-center">
                        <BrutalInput
                          placeholder="Exercise name"
                          value={e.name}
                          onChange={(ev: any) => updateEntry(i, "name", ev.target.value)}
                          className="flex-1 text-xs"
                          data-testid={`input-exercise-name-${i}`}
                        />
                        <button onClick={() => removeEntry(i)} className="text-muted-foreground hover:text-destructive p-1 shrink-0" data-testid={`button-remove-exercise-${i}`}>
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <div className="text-[9px] text-muted-foreground uppercase tracking-widest mb-0.5">Sets</div>
                          <BrutalInput
                            type="number"
                            value={e.sets}
                            onChange={(ev: any) => updateEntry(i, "sets", Number(ev.target.value))}
                            className="text-xs"
                            data-testid={`input-sets-${i}`}
                          />
                        </div>
                        <div>
                          <div className="text-[9px] text-muted-foreground uppercase tracking-widest mb-0.5">Reps</div>
                          <BrutalInput
                            type="number"
                            value={e.reps}
                            onChange={(ev: any) => updateEntry(i, "reps", Number(ev.target.value))}
                            className="text-xs"
                            data-testid={`input-reps-${i}`}
                          />
                        </div>
                        <div>
                          <div className="text-[9px] text-muted-foreground uppercase tracking-widest mb-0.5">Weight</div>
                          <BrutalInput
                            placeholder="e.g. 20kg"
                            value={e.weight}
                            onChange={(ev: any) => updateEntry(i, "weight", ev.target.value)}
                            className="text-xs"
                            data-testid={`input-weight-${i}`}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <BrutalButton
                className="w-full"
                variant="accent"
                disabled={summarize.isPending || entries.filter(e => e.name.trim()).length === 0}
                onClick={handleSubmit}
                data-testid="button-submit-log"
              >
                {summarize.isPending
                  ? <><Activity className="w-4 h-4 animate-pulse" /> Analysing…</>
                  : <><Zap className="w-4 h-4" /> Get AI Summary</>}
              </BrutalButton>

              {summarize.isError && (
                <p className="text-center text-xs text-destructive">Failed to generate summary — please try again.</p>
              )}
            </>
          ) : (
            /* ── AI Result ── */
            <div className="space-y-4">
              {/* Score Ring */}
              <div className="flex flex-col items-center gap-2">
                <div className="relative">
                  <svg width="140" height="140" viewBox="0 0 100 100">
                    <circle cx="50" cy="50" r="42" fill="none" stroke="hsl(206,100%,8%)" strokeWidth="6"/>
                    <circle
                      cx="50" cy="50" r="42" fill="none"
                      stroke="hsl(206,100%,50%)"
                      strokeWidth="6"
                      strokeDasharray={2 * Math.PI * 42}
                      strokeDashoffset={2 * Math.PI * 42 * (1 - result.score / 100)}
                      strokeLinecap="round"
                      transform="rotate(-90 50 50)"
                      style={{ transition: "stroke-dashoffset 1.2s ease" }}
                    />
                    <text x="50" y="44" textAnchor="middle" fill="hsl(206,100%,50%)"
                      fontSize="22" fontFamily="Oxanium,sans-serif" fontWeight="bold">
                      {Math.round(result.score)}
                    </text>
                    <text x="50" y="57" textAnchor="middle" fill="#6b7280"
                      fontSize="7" fontFamily="Inter,sans-serif" letterSpacing="1.5">
                      / 100
                    </text>
                    <text x="50" y="70" textAnchor="middle" fill="hsl(206,100%,60%)"
                      fontSize="7" fontFamily="Oxanium,sans-serif" letterSpacing="2" fontWeight="bold">
                      {scoreLabel(result.score).toUpperCase()}
                    </text>
                  </svg>
                </div>
              </div>

              {/* Insights */}
              <div className="bg-muted border-2 border-border rounded-sm p-4">
                <div className="flex items-center gap-2 mb-2">
                  <TrendingUp className="w-4 h-4 text-primary" />
                  <span className="font-display text-xs font-bold uppercase tracking-widest text-primary">AI Insights</span>
                </div>
                <p className="text-sm text-foreground leading-relaxed">{result.insights}</p>
              </div>

              {/* Highlights */}
              {result.highlights.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Star className="w-4 h-4 text-yellow-400" />
                    <span className="font-display text-xs font-bold uppercase tracking-widest text-yellow-400">Highlights</span>
                  </div>
                  {result.highlights.map((h, i) => (
                    <div key={i} className="flex items-start gap-2 bg-muted border border-border rounded-sm px-3 py-2">
                      <CheckCircle2 className="w-4 h-4 text-green-400 shrink-0 mt-0.5" />
                      <span className="text-xs text-foreground">{h}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Recommendations */}
              {result.recommendations.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Award className="w-4 h-4 text-primary" />
                    <span className="font-display text-xs font-bold uppercase tracking-widest text-primary">Next Session</span>
                  </div>
                  {result.recommendations.map((r, i) => (
                    <div key={i} className="flex items-start gap-2 bg-primary/5 border border-primary/20 rounded-sm px-3 py-2">
                      <span className="font-display text-primary font-bold text-xs shrink-0">{i + 1}.</span>
                      <span className="text-xs text-foreground">{r}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex gap-3">
                <BrutalButton
                  className="flex-1"
                  variant="ghost"
                  onClick={() => { setResult(null); }}
                  data-testid="button-log-again"
                >
                  <RotateCcw className="w-4 h-4" /> Log Again
                </BrutalButton>
                <BrutalButton
                  className="flex-1"
                  variant="primary"
                  onClick={onClose}
                  data-testid="button-done"
                >
                  Done
                </BrutalButton>
              </div>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}

// ─── Summary History ──────────────────────────────────────────────────────────

function SummaryHistory() {
  const { data: summaries, isLoading } = useWorkoutSummaries();
  const [expanded, setExpanded] = useState<number | null>(null);

  if (isLoading) {
    return (
      <BrutalCard title="Session History">
        <div className="space-y-2" aria-label="Loading session history">
          {[0, 1, 2].map((item) => (
            <div key={item} className="flex items-center gap-3 border border-border rounded-lg p-3">
              <Skeleton className="h-8 w-10" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-2.5 w-24" />
                <Skeleton className="h-2 w-32" />
              </div>
              <Skeleton className="h-4 w-8" />
            </div>
          ))}
        </div>
      </BrutalCard>
    );
  }
  if (!summaries || summaries.length === 0) return null;

  const scoreColor = (s: number | null) =>
    !s ? "text-muted-foreground" : s >= 80 ? "text-green-400" : s >= 60 ? "text-primary" : s >= 40 ? "text-yellow-400" : "text-red-400";

  return (
    <BrutalCard title="Session History">
      <div className="space-y-2">
        {summaries.map((s) => {
          const isOpen = expanded === s.id;
          return (
            <div key={s.id} className="border-2 border-border rounded-sm overflow-hidden" data-testid={`summary-${s.id}`}>
              <button
                className="w-full flex items-center justify-between px-3 py-2.5 hover:bg-muted/40 transition-colors"
                onClick={() => setExpanded(isOpen ? null : s.id)}
                data-testid={`toggle-summary-${s.id}`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`font-display text-xl font-bold tabular-nums ${scoreColor(s.score)}`}>
                    {s.score != null ? Math.round(s.score) : "–"}
                  </div>
                  <div className="text-left min-w-0">
                    <div className="font-display text-xs font-bold uppercase tracking-widest text-foreground truncate">{s.focus}</div>
                    <div className="text-[10px] text-muted-foreground uppercase tracking-widest">{s.date}{s.durationMins ? ` · ${s.durationMins}m` : ""}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {s.energyLevel != null && (
                    <div className="flex gap-0.5">
                      {[1,2,3,4,5].map(n => (
                        <div key={n} className={`w-1.5 h-3 rounded-full ${n <= s.energyLevel! ? "bg-primary" : "bg-border"}`} />
                      ))}
                    </div>
                  )}
                  {isOpen ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
                </div>
              </button>

              <AnimatePresence>
                {isOpen && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="overflow-hidden"
                  >
                    <div className="border-t-2 border-border px-3 py-3 space-y-3 bg-muted/20">
                      {s.insights && (
                        <p className="text-xs text-foreground leading-relaxed">{s.insights}</p>
                      )}
                      {s.highlights && s.highlights.length > 0 && (
                        <div className="space-y-1">
                          {s.highlights.map((h, i) => (
                            <div key={i} className="flex items-start gap-1.5">
                              <CheckCircle2 className="w-3 h-3 text-green-400 shrink-0 mt-0.5" />
                              <span className="text-[11px] text-foreground">{h}</span>
                            </div>
                          ))}
                        </div>
                      )}
                      {s.recommendations && s.recommendations.length > 0 && (
                        <div className="space-y-1 pt-1 border-t border-border">
                          <div className="text-[9px] text-primary font-bold uppercase tracking-widest mb-1">Next Session</div>
                          {s.recommendations.map((r, i) => (
                            <div key={i} className="flex items-start gap-1.5">
                              <span className="text-[10px] font-bold text-primary shrink-0">{i + 1}.</span>
                              <span className="text-[11px] text-foreground">{r}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
    </BrutalCard>
  );
}

function WorkoutPlanCard({ user, setFeedback }: { user: any; setFeedback: (s: string) => void }) {
  const planMutation = useGeneratePlan();
  const [days, setDays] = useState<(typeof PLAN_DAYS)[number][]>(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]);
  return (
    <BrutalCard title="Weekly Plan">
      <div className="flex items-center gap-2 mb-3">
        <Activity className="text-primary w-4 h-4" />
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-widest">Current Warpath</span>
      </div>
      {planMutation.isPending ? (
        <div className="space-y-2" aria-label="Generating workout plan">
          {[0, 1, 2, 3].map((item) => (
            <div key={item} className="flex items-start gap-3 py-2 border-b border-border/30 last:border-0">
              <Skeleton className="h-3 w-12" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-3 w-16" />
                <Skeleton className="h-2.5 w-full" />
                <Skeleton className="h-2 w-20" />
              </div>
            </div>
          ))}
        </div>
      ) : user.workoutPlan ? (
        <div className="space-y-2 max-h-64 overflow-y-auto custom-scrollbar">
          {Object.entries(user.workoutPlan).map(([day, data]: [string, any]) => (
            <div key={day} className="rounded-xl border border-border bg-muted/60 p-3">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="font-display text-[10px] font-bold uppercase tracking-[0.16em] text-foreground">{day}</span>
                <span className={`px-2 py-0.5 text-[9px] font-bold uppercase rounded-full ${
                  data.focus === "Pull" ? "bg-accent/15 text-accent" : "bg-primary/15 text-primary"
                }`}>{data.focus}</span>
              </div>
              <div className="text-foreground/80 text-[11px] font-medium leading-relaxed">
                {data.exercises?.join(", ")}
              </div>
              <div className="text-[10px] text-muted-foreground mt-1">{data.sets_reps}</div>
            </div>
          ))}
        </div>
      ) : (
        <div className="h-32 flex items-center justify-center border-2 border-dashed border-border rounded-sm">
          <span className="text-muted-foreground text-sm">No plan active</span>
        </div>
      )}
      <div className="mt-3 text-[10px] uppercase tracking-widest text-muted-foreground">Training days (max 5, others are rest days)</div>
      <div className="mt-1 flex gap-1">
        {PLAN_DAYS.map((day) => (
          <button
            key={day}
            onClick={() => setDays((cur) => cur.includes(day) ? (cur.length > 1 ? cur.filter((d) => d !== day) : cur) : cur.length < 5 ? [...cur, day] : cur)}
            className={`flex-1 rounded-lg border py-2 text-[10px] font-bold uppercase ${days.includes(day) ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground"}`}
            aria-pressed={days.includes(day)}
          >
            {day.slice(0, 3)}
          </button>
        ))}
      </div>
      <BrutalButton
        className="w-full mt-3"
        onClick={() => planMutation.mutate({ userId: USER_ID, daysPerWeek: days.length, days }, {
          onSuccess: () => setFeedback("New weekly plan generated. Time to execute.")
        })}
        disabled={planMutation.isPending}
      >
          {planMutation.isPending ? "Building Plan…" : "Generate New Plan"}
      </BrutalButton>
    </BrutalCard>
  );
}

function EnforceCard({ user, setFeedback }: { user: any; setFeedback: (s: string) => void }) {
  const enforceMutation = useEnforceWorkout();
  const completeMutation = useCompleteWorkout();
  const [muscle, setMuscle] = useState("");
  const [modalOpen, setModalOpen] = useState(false);

  const today = new Date().toLocaleDateString("en-US", { weekday: "long" });
  const plan = (user.workoutPlan as Record<string, any>) || {};
  const todayPlan = plan[today];
  const completeWorkout = async () => {
    const result = await completeMutation.mutateAsync({
      userId: USER_ID,
      completedDate: getLocalDateKey(),
    });
    setFeedback(`${result.feedback} Streak: ${result.streak} days.`);
  };

  return (
    <>
      <BrutalCard title="Today's Session">
        <div className="space-y-3">
          {todayPlan ? (
            <button
              onClick={() => setModalOpen(true)}
              className="w-full bg-primary/5 border border-primary/30 hover:border-primary p-3 text-left rounded-xl transition-colors active:scale-[0.98] group"
            >
              <div className="text-[9px] font-semibold text-muted-foreground uppercase tracking-widest mb-0.5">{today}</div>
              <div className="text-primary font-display text-lg uppercase">{todayPlan.focus}</div>
              <div className="text-foreground/60 text-xs mt-0.5 leading-relaxed">
                {todayPlan.exercises?.join(" · ")}
              </div>
              <div className="flex items-center justify-between text-primary text-[10px] font-semibold uppercase tracking-wider mt-2">
                <span>Ready to train</span>
                <ChevronRight className="w-3 h-3 group-hover:translate-x-1 transition-transform" />
              </div>
            </button>
          ) : (
            <div className="border-2 border-dashed border-border rounded-sm p-4 text-center">
              <span className="text-muted-foreground text-xs">No session scheduled today</span>
            </div>
          )}

          <div>
            <div className="text-[9px] font-semibold text-muted-foreground uppercase tracking-widest mb-1.5">Override Focus</div>
            <div className="flex gap-2">
              <BrutalInput
                placeholder="e.g. Chest & Triceps"
                value={muscle}
                onChange={(e: any) => setMuscle(e.target.value)}
                onKeyDown={(e: any) => {
                  if (e.key === "Enter" && muscle)
                    enforceMutation.mutate({ userId: USER_ID, proposedFocus: muscle }, {
                      onSuccess: (d) => { setFeedback(d.feedback); setMuscle(""); }
                    });
                }}
              />
              <BrutalButton
                onClick={() => enforceMutation.mutate({ userId: USER_ID, proposedFocus: muscle }, {
                  onSuccess: (d) => { setFeedback(d.feedback); setMuscle(""); }
                })}
                disabled={enforceMutation.isPending || !muscle}
                className="px-4 shrink-0"
              >
                Go
              </BrutalButton>
            </div>
          </div>
        </div>
      </BrutalCard>

      <AnimatePresence>
        {modalOpen && todayPlan && (
          <WorkoutModal
            plan={todayPlan}
            day={today}
            onClose={() => setModalOpen(false)}
            onComplete={completeWorkout}
            isCompleting={completeMutation.isPending}
          />
        )}
      </AnimatePresence>
    </>
  );
}

function ExcuseCard({ setFeedback }: { setFeedback: (s: string) => void }) {
  const mutation = useMotivateSkip();
  const [reason, setReason] = useState("stress");
  return (
    <BrutalCard title="Skip Request">
      <p className="text-xs text-muted-foreground mb-2.5">Submit your excuse. Prepare for the verdict.</p>
      <div className="relative mb-2.5">
        <select
          className="w-full bg-muted border-2 border-border px-3 py-2 font-sans text-xs text-foreground focus:outline-none focus:border-primary rounded-sm appearance-none cursor-pointer"
          value={reason}
          onChange={(e: any) => setReason(e.target.value)}
        >
          <option value="tired">I'm too tired</option>
          <option value="stress">Stressed from work</option>
          <option value="breakup">Going through a breakup</option>
          <option value="busy">Don't have time</option>
          <option value="sore">Muscles are sore</option>
        </select>
        <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-muted-foreground text-xs">▼</div>
      </div>
      <BrutalButton
        variant="destructive"
        className="w-full"
        disabled={mutation.isPending}
        onClick={() => mutation.mutate({ userId: USER_ID, reason }, { onSuccess: d => setFeedback(d.feedback) })}
      >
        <Skull className="w-4 h-4" />
        {mutation.isPending ? "Processing…" : "Submit Excuse"}
      </BrutalButton>
    </BrutalCard>
  );
}

// ─── Exercise SVG Animations ──────────────────────────────────────────────────

const S = { stroke: "hsl(206,100%,50%)", strokeWidth: "3", strokeLinecap: "round" as const };
const HEAD = { fill: "none", stroke: "hsl(206,100%,50%)", strokeWidth: "2.5" };
const SP = { calcMode: "spline" as const, keySplines: "0.45 0 0.55 1;0.45 0 0.55 1", repeatCount: "indefinite" as const };
const D = "2s";

function SquatAnim() {
  return (
    <svg viewBox="0 0 100 120" className="w-full h-full">
      <circle cx="50" cy="12" r="8" {...HEAD} />
      {/* body */}
      <line x1="50" y1="20" x2="50" y2="55" {...S}><animate attributeName="y2" values="55;70;55" dur={D} {...SP} /></line>
      {/* L arm extends forward on squat */}
      <line x1="50" y1="32" x2="33" y2="50" {...S}><animate attributeName="x2" values="33;18;33" dur={D} {...SP} /><animate attributeName="y2" values="50;57;50" dur={D} {...SP} /></line>
      {/* R arm */}
      <line x1="50" y1="32" x2="67" y2="50" {...S}><animate attributeName="x2" values="67;82;67" dur={D} {...SP} /><animate attributeName="y2" values="50;57;50" dur={D} {...SP} /></line>
      {/* L thigh */}
      <line x1="50" y1="55" x2="38" y2="80" {...S}><animate attributeName="y1" values="55;70;55" dur={D} {...SP} /><animate attributeName="x2" values="38;25;38" dur={D} {...SP} /><animate attributeName="y2" values="80;90;80" dur={D} {...SP} /></line>
      {/* L calf */}
      <line x1="38" y1="80" x2="38" y2="108" {...S}><animate attributeName="x1" values="38;25;38" dur={D} {...SP} /><animate attributeName="y1" values="80;90;80" dur={D} {...SP} /></line>
      {/* R thigh */}
      <line x1="50" y1="55" x2="62" y2="80" {...S}><animate attributeName="y1" values="55;70;55" dur={D} {...SP} /><animate attributeName="x2" values="62;75;62" dur={D} {...SP} /><animate attributeName="y2" values="80;90;80" dur={D} {...SP} /></line>
      {/* R calf */}
      <line x1="62" y1="80" x2="62" y2="108" {...S}><animate attributeName="x1" values="62;75;62" dur={D} {...SP} /><animate attributeName="y1" values="80;90;80" dur={D} {...SP} /></line>
    </svg>
  );
}

function PushUpAnim() {
  return (
    <svg viewBox="0 0 100 120" className="w-full h-full">
      {/* Ground line */}
      <line x1="5" y1="85" x2="95" y2="85" stroke="hsl(206,100%,30%)" strokeWidth="1.5" strokeDasharray="4 3" />
      {/* Side view: head */}
      <circle cx="82" cy="48" r="7" {...HEAD}><animate attributeName="cy" values="48;54;48" dur={D} {...SP} /></circle>
      {/* Body (plank, horizontal) */}
      <line x1="76" y1="52" x2="22" y2="62" {...S}><animate attributeName="y1" values="52;58;52" dur={D} {...SP} /><animate attributeName="y2" values="62;68;62" dur={D} {...SP} /></line>
      {/* Front arm upper */}
      <line x1="64" y1="55" x2="58" y2="65" {...S}><animate attributeName="y1" values="55;61;55" dur={D} {...SP} /></line>
      {/* Front arm lower / hand */}
      <line x1="58" y1="65" x2="54" y2="85" {...S}><animate attributeName="x1" values="58;55;58" dur={D} {...SP} /><animate attributeName="y1" values="65;71;65" dur={D} {...SP} /></line>
      {/* Back arm */}
      <line x1="44" y1="58" x2="40" y2="68" {...S}><animate attributeName="y1" values="58;64;58" dur={D} {...SP} /></line>
      <line x1="40" y1="68" x2="36" y2="85" {...S}><animate attributeName="y1" values="68;74;68" dur={D} {...SP} /></line>
      {/* Legs */}
      <line x1="22" y1="62" x2="14" y2="72" {...S}><animate attributeName="y1" values="62;68;62" dur={D} {...SP} /></line>
      <line x1="14" y1="72" x2="10" y2="85" {...S} />
    </svg>
  );
}

function CurlAnim() {
  return (
    <svg viewBox="0 0 100 120" className="w-full h-full">
      <circle cx="50" cy="12" r="8" {...HEAD} />
      {/* Body */}
      <line x1="50" y1="20" x2="50" y2="58" {...S} />
      {/* L arm hanging */}
      <line x1="50" y1="30" x2="33" y2="50" {...S} />
      <line x1="33" y1="50" x2="28" y2="72" {...S} />
      {/* R upper arm fixed */}
      <line x1="50" y1="30" x2="67" y2="50" {...S} />
      {/* R forearm curls */}
      <line x1="67" y1="50" x2="72" y2="72" {...S}><animate attributeName="x2" values="72;60;72" dur={D} {...SP} /><animate attributeName="y2" values="72;30;72" dur={D} {...SP} /></line>
      {/* Legs */}
      <line x1="50" y1="58" x2="38" y2="85" {...S} />
      <line x1="38" y1="85" x2="36" y2="108" {...S} />
      <line x1="50" y1="58" x2="62" y2="85" {...S} />
      <line x1="62" y1="85" x2="64" y2="108" {...S} />
    </svg>
  );
}

function PressAnim() {
  return (
    <svg viewBox="0 0 100 120" className="w-full h-full">
      <circle cx="50" cy="12" r="8" {...HEAD} />
      <line x1="50" y1="20" x2="50" y2="58" {...S} />
      {/* L arm: elbow fixed, hand presses up */}
      <line x1="50" y1="30" x2="30" y2="40" {...S}><animate attributeName="x2" values="30;25;30" dur={D} {...SP} /><animate attributeName="y2" values="40;30;40" dur={D} {...SP} /></line>
      <line x1="30" y1="40" x2="22" y2="30" {...S}><animate attributeName="x1" values="30;25;30" dur={D} {...SP} /><animate attributeName="y1" values="40;30;40" dur={D} {...SP} /><animate attributeName="x2" values="22;20;22" dur={D} {...SP} /><animate attributeName="y2" values="30;6;30" dur={D} {...SP} /></line>
      {/* R arm */}
      <line x1="50" y1="30" x2="70" y2="40" {...S}><animate attributeName="x2" values="70;75;70" dur={D} {...SP} /><animate attributeName="y2" values="40;30;40" dur={D} {...SP} /></line>
      <line x1="70" y1="40" x2="78" y2="30" {...S}><animate attributeName="x1" values="70;75;70" dur={D} {...SP} /><animate attributeName="y1" values="40;30;40" dur={D} {...SP} /><animate attributeName="x2" values="78;80;78" dur={D} {...SP} /><animate attributeName="y2" values="30;6;30" dur={D} {...SP} /></line>
      {/* Legs */}
      <line x1="50" y1="58" x2="38" y2="85" {...S} />
      <line x1="38" y1="85" x2="36" y2="108" {...S} />
      <line x1="50" y1="58" x2="62" y2="85" {...S} />
      <line x1="62" y1="85" x2="64" y2="108" {...S} />
    </svg>
  );
}

function RowAnim() {
  return (
    <svg viewBox="0 0 100 120" className="w-full h-full">
      {/* Bent-over row: body angled ~45° */}
      <circle cx="78" cy="28" r="8" {...HEAD} />
      {/* Torso angled */}
      <line x1="72" y1="34" x2="38" y2="62" {...S} />
      {/* L arm hanging */}
      <line x1="55" y1="46" x2="48" y2="70" {...S} />
      {/* R arm pulling */}
      <line x1="55" y1="46" x2="70" y2="55" {...S}><animate attributeName="x2" values="70;62;70" dur={D} {...SP} /><animate attributeName="y2" values="55;48;55" dur={D} {...SP} /></line>
      <line x1="70" y1="55" x2="82" y2="70" {...S}><animate attributeName="x1" values="70;62;70" dur={D} {...SP} /><animate attributeName="y1" values="55;48;55" dur={D} {...SP} /><animate attributeName="x2" values="82;70;82" dur={D} {...SP} /><animate attributeName="y2" values="70;62;70" dur={D} {...SP} /></line>
      {/* Legs */}
      <line x1="38" y1="62" x2="30" y2="90" {...S} />
      <line x1="30" y1="90" x2="28" y2="112" {...S} />
      <line x1="38" y1="62" x2="50" y2="88" {...S} />
      <line x1="50" y1="88" x2="52" y2="112" {...S} />
    </svg>
  );
}

function LungeAnim() {
  return (
    <svg viewBox="0 0 100 120" className="w-full h-full">
      <circle cx="50" cy="12" r="8" {...HEAD} />
      <line x1="50" y1="20" x2="50" y2="55" {...S}><animate attributeName="y2" values="55;62;55" dur={D} {...SP} /></line>
      {/* Arms for balance */}
      <line x1="50" y1="30" x2="33" y2="48" {...S} />
      <line x1="50" y1="30" x2="67" y2="48" {...S} />
      {/* Front leg (left) — thigh steps forward */}
      <line x1="50" y1="55" x2="34" y2="80" {...S}><animate attributeName="y1" values="55;62;55" dur={D} {...SP} /><animate attributeName="x2" values="34;28;34" dur={D} {...SP} /><animate attributeName="y2" values="80;85;80" dur={D} {...SP} /></line>
      <line x1="34" y1="80" x2="28" y2="108" {...S}><animate attributeName="x1" values="34;28;34" dur={D} {...SP} /><animate attributeName="y1" values="80;85;80" dur={D} {...SP} /></line>
      {/* Back leg (right) — knee drops toward ground */}
      <line x1="50" y1="55" x2="68" y2="72" {...S}><animate attributeName="y1" values="55;62;55" dur={D} {...SP} /><animate attributeName="x2" values="68;72;68" dur={D} {...SP} /><animate attributeName="y2" values="72;82;72" dur={D} {...SP} /></line>
      <line x1="68" y1="72" x2="72" y2="108" {...S}><animate attributeName="x1" values="68;72;68" dur={D} {...SP} /><animate attributeName="y1" values="72;82;72" dur={D} {...SP} /></line>
    </svg>
  );
}

function BridgeAnim() {
  return (
    <svg viewBox="0 0 100 120" className="w-full h-full">
      <line x1="5" y1="108" x2="95" y2="108" stroke="hsl(206,100%,30%)" strokeWidth="1.5" strokeDasharray="4 3" />
      {/* Head on ground */}
      <circle cx="18" cy="100" r="7" {...HEAD} />
      {/* Torso rises */}
      <line x1="24" y1="100" x2="55" y2="95" {...S}><animate attributeName="y2" values="95;78;95" dur={D} {...SP} /></line>
      {/* Hips */}
      <line x1="55" y1="95" x2="58" y2="108" {...S}><animate attributeName="y1" values="95;78;95" dur={D} {...SP} /></line>
      {/* Upper back */}
      <line x1="24" y1="100" x2="14" y2="108" {...S} />
      {/* Thigh down to knee */}
      <line x1="55" y1="95" x2="70" y2="108" {...S}><animate attributeName="y1" values="95;78;95" dur={D} {...SP} /></line>
      {/* Lower leg */}
      <line x1="70" y1="108" x2="82" y2="90" {...S} />
      <line x1="82" y1="90" x2="88" y2="108" {...S} />
    </svg>
  );
}

function DipAnim() {
  return (
    <svg viewBox="0 0 100 120" className="w-full h-full">
      {/* Bar lines */}
      <line x1="20" y1="40" x2="20" y2="20" stroke="hsl(206,100%,35%)" strokeWidth="4" />
      <line x1="80" y1="40" x2="80" y2="20" stroke="hsl(206,100%,35%)" strokeWidth="4" />
      <line x1="15" y1="40" x2="25" y2="40" stroke="hsl(206,100%,35%)" strokeWidth="3" />
      <line x1="75" y1="40" x2="85" y2="40" stroke="hsl(206,100%,35%)" strokeWidth="3" />
      {/* Head */}
      <circle cx="50" cy="42" r="8" {...HEAD}><animate attributeName="cy" values="42;52;42" dur={D} {...SP} /></circle>
      {/* Body */}
      <line x1="50" y1="50" x2="50" y2="82" {...S}><animate attributeName="y1" values="50;60;50" dur={D} {...SP} /><animate attributeName="y2" values="82;92;82" dur={D} {...SP} /></line>
      {/* L arm */}
      <line x1="50" y1="56" x2="22" y2="40" {...S}><animate attributeName="y1" values="56;66;56" dur={D} {...SP} /></line>
      {/* R arm */}
      <line x1="50" y1="56" x2="78" y2="40" {...S}><animate attributeName="y1" values="56;66;56" dur={D} {...SP} /></line>
      {/* Legs hanging */}
      <line x1="50" y1="82" x2="40" y2="105" {...S}><animate attributeName="y1" values="82;92;82" dur={D} {...SP} /></line>
      <line x1="50" y1="82" x2="60" y2="105" {...S}><animate attributeName="y1" values="82;92;82" dur={D} {...SP} /></line>
    </svg>
  );
}

function RaiseAnim() {
  return (
    <svg viewBox="0 0 100 120" className="w-full h-full">
      <circle cx="50" cy="12" r="8" {...HEAD} />
      <line x1="50" y1="20" x2="50" y2="58" {...S} />
      {/* Arms lateral raise */}
      <line x1="50" y1="30" x2="33" y2="50" {...S}><animate attributeName="x2" values="33;18;33" dur={D} {...SP} /><animate attributeName="y2" values="50;30;50" dur={D} {...SP} /></line>
      <line x1="50" y1="30" x2="67" y2="50" {...S}><animate attributeName="x2" values="67;82;67" dur={D} {...SP} /><animate attributeName="y2" values="50;30;50" dur={D} {...SP} /></line>
      {/* Legs */}
      <line x1="50" y1="58" x2="38" y2="85" {...S} />
      <line x1="38" y1="85" x2="36" y2="108" {...S} />
      <line x1="50" y1="58" x2="62" y2="85" {...S} />
      <line x1="62" y1="85" x2="64" y2="108" {...S} />
      {/* Rise on toes: whole body shifts up */}
      <animateTransform attributeName="transform" type="translate" values="0,0;0,-5;0,0" dur={D} repeatCount="indefinite" calcMode="spline" keySplines="0.45 0 0.55 1;0.45 0 0.55 1" />
    </svg>
  );
}

function DefaultAnim() {
  return (
    <svg viewBox="0 0 100 120" className="w-full h-full">
      <g>
        <circle cx="50" cy="12" r="8" {...HEAD} />
        <line x1="50" y1="20" x2="50" y2="58" {...S} />
        <line x1="50" y1="30" x2="33" y2="50" {...S} />
        <line x1="50" y1="30" x2="67" y2="50" {...S} />
        <line x1="50" y1="58" x2="38" y2="85" {...S} />
        <line x1="38" y1="85" x2="36" y2="108" {...S} />
        <line x1="50" y1="58" x2="62" y2="85" {...S} />
        <line x1="62" y1="85" x2="64" y2="108" {...S} />
        <animateTransform attributeName="transform" type="translate" values="0,0;0,-4;0,0" dur="1.4s" repeatCount="indefinite" calcMode="spline" keySplines="0.45 0 0.55 1;0.45 0 0.55 1" />
      </g>
    </svg>
  );
}

const ANIM_MAP: Record<string, () => JSX.Element> = {
  squat: SquatAnim,
  push_up: PushUpAnim,
  curl: CurlAnim,
  press: PressAnim,
  row: RowAnim,
  lunge: LungeAnim,
  bridge: BridgeAnim,
  dip: DipAnim,
  raise: RaiseAnim,
  default: DefaultAnim,
};

function ExerciseAnimation({ animationKey }: { animationKey: string }) {
  const Anim = ANIM_MAP[animationKey] || DefaultAnim;
  return (
    <div className="flex items-center justify-center w-24 h-24 shrink-0">
      <Anim />
    </div>
  );
}

// ─── Guide Modal (full-screen) ────────────────────────────────────────────────

function GuideModal({ onClose }: { onClose: () => void }) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const { data, isLoading, isError } = useGuideExercise(query);

  const submit = () => {
    const trimmed = search.trim();
    if (trimmed) setQuery(trimmed);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: "100%" }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: "100%" }}
      transition={{ duration: 0.32, ease: [0.32, 0.72, 0, 1] }}
      className="fixed inset-0 z-50 bg-background app-shell flex flex-col max-w-[430px] mx-auto"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b-2 border-border shrink-0">
        <div>
          <div className="text-[10px] font-semibold text-muted-foreground uppercase tracking-widest">AI Coaching</div>
          <div className="font-display text-xl text-primary uppercase mt-0.5">Exercise Guide</div>
        </div>
        <button
          onClick={onClose}
          data-testid="button-guide-close"
          className="w-9 h-9 flex items-center justify-center border-2 border-border rounded-sm text-muted-foreground hover:text-primary hover:border-primary transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Search bar */}
      <div className="flex gap-2 px-5 py-3 border-b border-border shrink-0">
        <BrutalInput
          placeholder="e.g. squart, bicep curl, pushup…"
          value={search}
          data-testid="input-exercise-search"
          onChange={(e: any) => setSearch(e.target.value)}
          onKeyDown={(e: any) => e.key === "Enter" && submit()}
          className="flex-1"
        />
        <BrutalButton onClick={submit} variant="accent" className="px-4 shrink-0" data-testid="button-exercise-search">
          <Search className="w-4 h-4" />
        </BrutalButton>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto custom-scrollbar px-5 py-4">
        <AnimatePresence mode="wait">
          {isLoading && (
            <motion.div key="loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="space-y-3 py-6">
              <Skeleton className="h-36 w-full rounded-xl" />
              <Skeleton className="h-4 w-40 mx-auto" />
              <Skeleton className="h-3 w-28 mx-auto" />
              <div className="space-y-2 pt-3">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-11/12" />
              </div>
            </motion.div>
          )}

          {isError && !isLoading && (
            <motion.div key="error" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="text-destructive text-sm py-10 text-center">
              Couldn't load guide — try again.
            </motion.div>
          )}

          {!query && !isLoading && (
            <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="flex flex-col items-center gap-4 py-10">
              <div className="w-40 h-40"><DefaultAnim /></div>
              <div className="text-center">
                <p className="font-display text-foreground font-bold uppercase tracking-wider mb-1">Search Any Exercise</p>
                <p className="text-muted-foreground text-xs">Typos are fine — AI will figure it out</p>
              </div>
            </motion.div>
          )}

          {data && !isLoading && (
            <motion.div key={data.exerciseName} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }} transition={{ duration: 0.22 }}>

              {/* Big animation + name */}
              <div className="flex flex-col items-center mb-5">
                <div className="w-44 h-44 mb-3">
                  <ExerciseAnimation animationKey={data.animationKey} />
                </div>
                <p className="font-display font-bold text-primary text-2xl uppercase tracking-wider text-center leading-tight">
                  {data.exerciseName}
                </p>
                <div className="flex flex-wrap gap-1.5 justify-center mt-2">
                  {(data.muscles || []).map((m) => (
                    <span key={m} className="text-[10px] bg-primary/10 text-primary border border-primary/30 rounded-sm px-2 py-0.5 font-medium uppercase tracking-wide">
                      {m}
                    </span>
                  ))}
                </div>
              </div>

              {/* Steps */}
              <div className="bg-muted border-2 border-border rounded-sm p-4 mb-3">
                <p className="text-[10px] font-display font-bold uppercase tracking-widest text-muted-foreground mb-3">How To Do It</p>
                <ol className="space-y-3">
                  {(data.steps || []).map((step, i) => (
                    <li key={i} className="flex gap-3 text-sm text-foreground leading-snug">
                      <span className="text-primary font-display font-bold text-base shrink-0 w-5 pt-0.5">{i + 1}</span>
                      <span>{step.replace(/^Step\s*\d+:\s*/i, "")}</span>
                    </li>
                  ))}
                </ol>
              </div>

              {/* Coach Tips */}
              {(data.tips || []).length > 0 && (
                <div className="border-2 border-accent/30 bg-accent/5 rounded-sm p-4">
                  <p className="text-[10px] font-display font-bold uppercase tracking-widest text-accent mb-2">Coach Tips</p>
                  <div className="space-y-2">
                    {(data.tips || []).map((tip, i) => (
                      <div key={i} className="flex gap-2 items-start text-sm text-foreground">
                        <span className="text-accent shrink-0 mt-0.5">▸</span>
                        <span>{tip}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

// ─── Guide Card (compact tap-to-open) ────────────────────────────────────────

function GuideCard({ onOpen }: { onOpen: () => void }) {
  return (
    <motion.button
      onClick={onOpen}
      whileTap={{ scale: 0.98 }}
      data-testid="button-open-guide"
      className="w-full text-left border-2 border-accent bg-card rounded-sm overflow-hidden active:brightness-90 transition-all"
    >
      <div className="px-3 pt-3 pb-1.5 border-b-2 border-accent flex items-center justify-between">
        <span className="font-display text-xs font-bold uppercase tracking-widest text-accent">Exercise Guide</span>
        <span className="text-[9px] text-muted-foreground border border-border rounded-sm px-1.5 py-0.5 font-semibold uppercase tracking-wider">Tap to open</span>
      </div>
      <div className="p-3 flex items-center gap-3">
        <div className="w-12 h-12 shrink-0 opacity-80">
          <DefaultAnim />
        </div>
        <div>
          <p className="font-display text-foreground font-bold uppercase tracking-wide text-xs leading-tight mb-0.5">
            Search Any Exercise
          </p>
          <p className="text-[10px] text-muted-foreground">
            AI coaching with step-by-step guide &amp; animation. Typos OK.
          </p>
        </div>
      </div>
    </motion.button>
  );
}

function MusicCard({
  setFeedback,
  onStartMusic,
  musicPlaying,
  activeMusicTitle,
}: {
  setFeedback: (s: string) => void;
  onStartMusic: (trackIndex?: number) => void;
  musicPlaying: boolean;
  activeMusicTitle: string;
}) {
  const mutation = useIntegrateMusic();
  const [platform, setPlatform] = useState("Spotify");
  const [intensity, setIntensity] = useState("high");

  const startSessionAudio = () => {
    mutation.mutate(
      { userId: USER_ID, platform, workoutIntensity: intensity },
      {
        onSuccess: (data) => {
          onStartMusic(intensity === "low" ? 1 : 0);
          setFeedback(`${data.feedback} — ${data.playlist.join(", ")}`);
        },
      },
    );
  };

  return (
    <BrutalCard>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary">
            <Music className="h-4 w-4" />
          </div>
          <div>
            <div className="font-display text-xs font-bold uppercase tracking-[0.16em] text-foreground">Session audio</div>
            <div className="mt-0.5 text-[9px] uppercase tracking-widest text-muted-foreground">
              {musicPlaying ? "Playing across ATHLYT" : "Ready when you are"}
            </div>
          </div>
        </div>
        <div className="rounded-full border border-primary/30 bg-primary/10 px-2 py-1 text-[8px] font-display font-bold uppercase tracking-wider text-primary">
          Local player
        </div>
      </div>

      <div className="mb-3 flex items-center gap-3 rounded-2xl border border-border bg-gradient-to-br from-[#102d47] via-card to-card p-3">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 shadow-[0_0_20px_hsl(188_100%_53%_/_0.2)]">
          <Disc3 className={`h-7 w-7 text-white ${musicPlaying ? "animate-[spin_4s_linear_infinite]" : ""}`} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[9px] font-semibold uppercase tracking-[0.16em] text-primary">{musicPlaying ? "Now playing" : "Next up"}</div>
          <div className="mt-1 truncate font-display text-sm font-bold uppercase text-foreground">{activeMusicTitle}</div>
          <div className="mt-0.5 truncate text-[10px] text-muted-foreground">ATHLYT Training Audio · user-controlled</div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="mb-1.5 block text-[9px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Source</span>
          <select
            className="w-full appearance-none rounded-xl border border-border bg-muted px-3 py-2.5 text-xs text-foreground focus:border-primary focus:outline-none"
            value={platform}
            onChange={(event) => setPlatform(event.target.value)}
          >
            <option value="Spotify">Spotify</option>
            <option value="Apple Music">Apple Music</option>
            <option value="Local">Local Library</option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[9px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Energy</span>
          <select
            className="w-full appearance-none rounded-xl border border-border bg-muted px-3 py-2.5 text-xs text-foreground focus:border-primary focus:outline-none"
            value={intensity}
            onChange={(event) => setIntensity(event.target.value)}
          >
            <option value="high">High energy</option>
            <option value="low">Recovery</option>
          </select>
        </label>
      </div>

      <BrutalButton
        className="mt-3 w-full"
        variant="primary"
        disabled={mutation.isPending}
        onClick={startSessionAudio}
        data-testid="button-start-session-audio"
      >
        <Play className="h-4 w-4 fill-current" />
        {mutation.isPending ? "Preparing session…" : musicPlaying ? "Restart session audio" : "Start session audio"}
      </BrutalButton>
      <div className="mt-2 text-center text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
        The player stays active when you switch tabs · stop it yourself anytime
      </div>
    </BrutalCard>
  );
}

// ─── Time Tab ─────────────────────────────────────────────────────────────────

function TimeTab({ setFeedback, alarms, setAlarms }: {
  setFeedback: (s: string) => void;
  alarms: AlarmItem[];
  setAlarms: React.Dispatch<React.SetStateAction<AlarmItem[]>>;
}) {
  const REST_PRESETS = [30, 45, 60, 90, 120, 180];

  // ── Rest Timer ──
  const [restTotal, setRestTotal] = useState(60);
  const [restLeft, setRestLeft]   = useState(60);
  const [restRun, setRestRun]     = useState(false);
  const [restFS,  setRestFS]      = useState(false);   // full-screen
  const restRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (restRun) {
      restRef.current = setInterval(() => {
        setRestLeft(t => {
          if (t <= 1) {
            clearInterval(restRef.current!);
            setRestRun(false);
            playBeep();
            if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
            return 0;
          }
          return t - 1;
        });
      }, 1000);
    } else {
      if (restRef.current) clearInterval(restRef.current);
    }
    return () => { if (restRef.current) clearInterval(restRef.current); };
  }, [restRun]);

  const resetRest = (secs?: number) => {
    setRestRun(false);
    const t = secs ?? restTotal;
    setRestTotal(t);
    setRestLeft(t);
  };

  // ── Stopwatch ──
  const [swMs, setSwMs]       = useState(0);
  const [swRun, setSwRun]     = useState(false);
  const [swLaps, setSwLaps]   = useState<number[]>([]);
  const swBase = useRef(0);
  const swRef  = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (swRun) {
      swBase.current = Date.now() - swMs;
      swRef.current = setInterval(() => setSwMs(Date.now() - swBase.current), 50);
    } else {
      if (swRef.current) clearInterval(swRef.current);
    }
    return () => { if (swRef.current) clearInterval(swRef.current); };
  }, [swRun]);

  const resetSw = () => { setSwRun(false); setSwMs(0); setSwLaps([]); };

  // ── Alarms ──
  const [newTime,  setNewTime]  = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const setOnline = () => setIsOnline(true);
    const setOffline = () => setIsOnline(false);
    window.addEventListener("online", setOnline);
    window.addEventListener("offline", setOffline);
    return () => {
      window.removeEventListener("online", setOnline);
      window.removeEventListener("offline", setOffline);
    };
  }, []);

  const addAlarm = () => {
    if (!newTime) return;
    if ("Notification" in window && Notification.permission === "default") {
      void Notification.requestPermission();
    }
    setAlarms(a => [...a, { id: Date.now().toString(), time: newTime, label: newLabel.trim() || "Workout" }]);
    setNewTime(""); setNewLabel("");
  };

  // ── Formatters ──
  const fmtCD = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  const fmtSW = (ms: number) => {
    const m  = Math.floor(ms / 60000);
    const s  = Math.floor((ms % 60000) / 1000);
    const cs = Math.floor((ms % 1000) / 10);
    return `${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}.${String(cs).padStart(2,"0")}`;
  };

  const R     = 44;
  const circ  = 2 * Math.PI * R;
  const prog  = restLeft / restTotal;
  const done  = restLeft === 0;
  const ringColor = done ? "hsl(0,80%,55%)" : "hsl(206,100%,50%)";

  return (
    <div className="p-3 space-y-3">

      {/* ── Rest Timer ── */}
      <BrutalCard title="Rest Timer" accent>
        <div className="flex flex-col items-center gap-3">

          {/* Ring — tap to go full-screen */}
          <button
            onClick={() => setRestFS(true)}
            data-testid="button-rest-fullscreen"
            className="rounded-full focus:outline-none active:scale-95 transition-transform"
            aria-label="Open full-screen timer"
          >
            <svg width="160" height="160" viewBox="0 0 100 100">
              <circle cx="50" cy="50" r={R} fill="none" stroke="hsl(206,100%,8%)" strokeWidth="6"/>
              <circle
                cx="50" cy="50" r={R} fill="none"
                stroke={ringColor}
                strokeWidth="6"
                strokeDasharray={circ}
                strokeDashoffset={circ * (1 - prog)}
                strokeLinecap="round"
                transform="rotate(-90 50 50)"
                style={{ transition: restRun ? "stroke-dashoffset 0.9s linear" : "none" }}
              />
              <text x="50" y="46" textAnchor="middle" fill={ringColor}
                fontSize="20" fontFamily="Oxanium,sans-serif" fontWeight="bold">
                {fmtCD(restLeft)}
              </text>
              <text x="50" y="60" textAnchor="middle" fill="#6b7280"
                fontSize="7" fontFamily="Inter,sans-serif" letterSpacing="1.5">
                {restRun ? "RESTING" : done ? "DONE!" : "READY"}
              </text>
              <text x="50" y="76" textAnchor="middle" fill="hsl(206,100%,40%)"
                fontSize="5" fontFamily="Inter,sans-serif" letterSpacing="1">
                TAP TO EXPAND
              </text>
            </svg>
          </button>

          {/* Presets */}
          <div className="flex gap-1.5 flex-wrap justify-center">
            {REST_PRESETS.map(s => (
              <button
                key={s}
                onClick={() => resetRest(s)}
                data-testid={`preset-${s}`}
                className={`px-3 py-1 rounded-sm border-2 text-xs font-display font-bold uppercase tracking-wide transition-all
                  ${restTotal === s && !restRun
                    ? "border-primary bg-primary/20 text-primary"
                    : "border-border text-muted-foreground hover:border-primary hover:text-primary"}`}
              >
                {s < 60 ? `${s}s` : `${s / 60}m`}
              </button>
            ))}
          </div>

          {/* Controls */}
          <div className="flex gap-3 w-full">
            <BrutalButton
              className="flex-1"
              variant={restRun ? "ghost" : "accent"}
              data-testid="button-rest-toggle"
              onClick={() => { if (done) { resetRest(); } else { setRestRun(r => !r); } }}
            >
              {done
                ? <><RotateCcw className="w-4 h-4" /> Reset</>
                : restRun
                  ? <><Pause className="w-4 h-4" /> Pause</>
                  : <><Play  className="w-4 h-4" /> Start</>}
            </BrutalButton>
            <BrutalButton variant="ghost" onClick={() => resetRest()} className="px-4" data-testid="button-rest-reset">
              <RotateCcw className="w-4 h-4" />
            </BrutalButton>
          </div>
        </div>
      </BrutalCard>

      {/* ── Full-Screen Rest Timer Overlay ── */}
      <AnimatePresence>
        {restFS && (
          <motion.div
            className="fixed inset-0 z-50 flex flex-col items-center justify-center"
            style={{ background: "hsl(215,28%,6%)" }}
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
          >
            {/* Close button */}
            <button
              onClick={() => setRestFS(false)}
              data-testid="button-rest-fs-close"
              className="absolute top-10 right-5 text-muted-foreground hover:text-foreground transition-colors p-2"
              aria-label="Collapse timer"
            >
              <ChevronDown className="w-7 h-7" />
            </button>

            {/* Label */}
            <div className="font-display text-xs font-bold uppercase tracking-[0.3em] text-muted-foreground mb-8">
              Rest Timer
            </div>

            {/* Large ring */}
            {(() => {
              const RF    = 42;
              const circF = 2 * Math.PI * RF;
              return (
                <svg width="300" height="300" viewBox="0 0 100 100">
                  {/* Subtle glow track */}
                  <circle cx="50" cy="50" r={RF} fill="none" stroke="hsl(206,100%,6%)" strokeWidth="7"/>
                  {/* Progress arc */}
                  <circle
                    cx="50" cy="50" r={RF} fill="none"
                    stroke={done ? "hsl(0,80%,55%)" : "hsl(206,100%,50%)"}
                    strokeWidth="7"
                    strokeDasharray={circF}
                    strokeDashoffset={circF * (1 - prog)}
                    strokeLinecap="round"
                    transform="rotate(-90 50 50)"
                    style={{ transition: restRun ? "stroke-dashoffset 0.9s linear" : "none" }}
                  />
                  {/* Time */}
                  <text x="50" y="45" textAnchor="middle"
                    fill={done ? "hsl(0,80%,55%)" : "hsl(206,100%,50%)"}
                    fontSize="22" fontFamily="Oxanium,sans-serif" fontWeight="bold">
                    {fmtCD(restLeft)}
                  </text>
                  {/* Status */}
                  <text x="50" y="60" textAnchor="middle" fill="#6b7280"
                    fontSize="6.5" fontFamily="Inter,sans-serif" letterSpacing="2">
                    {restRun ? "RESTING" : done ? "DONE!" : "READY"}
                  </text>
                </svg>
              );
            })()}

            {/* Presets */}
            <div className="flex gap-2 flex-wrap justify-center mt-6 px-8">
              {REST_PRESETS.map(s => (
                <button
                  key={s}
                  onClick={() => resetRest(s)}
                  className={`px-4 py-2 rounded-sm border-2 text-sm font-display font-bold uppercase tracking-wide transition-all
                    ${restTotal === s && !restRun
                      ? "border-primary bg-primary/20 text-primary"
                      : "border-border text-muted-foreground hover:border-primary hover:text-primary"}`}
                >
                  {s < 60 ? `${s}s` : `${s / 60}m`}
                </button>
              ))}
            </div>

            {/* Controls */}
            <div className="flex gap-4 mt-8 px-10 w-full max-w-[360px]">
              <BrutalButton
                className="flex-1"
                size="lg"
                variant={restRun ? "ghost" : "accent"}
                data-testid="button-rest-fs-toggle"
                onClick={() => { if (done) { resetRest(); } else { setRestRun(r => !r); } }}
              >
                {done
                  ? <><RotateCcw className="w-5 h-5" /> Reset</>
                  : restRun
                    ? <><Pause className="w-5 h-5" /> Pause</>
                    : <><Play  className="w-5 h-5" /> Start</>}
              </BrutalButton>
              <BrutalButton
                variant="ghost"
                size="lg"
                className="px-5"
                data-testid="button-rest-fs-reset"
                onClick={() => resetRest()}
              >
                <RotateCcw className="w-5 h-5" />
              </BrutalButton>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Stopwatch ── */}
      <BrutalCard title="Stopwatch">
        <div className="flex flex-col items-center gap-3">
          <div className="font-display text-4xl text-foreground tabular-nums tracking-tight select-none">
            {fmtSW(swMs)}
          </div>
          <div className="flex gap-2.5 w-full">
            <BrutalButton
              className="flex-1"
              variant={swRun ? "ghost" : "primary"}
              data-testid="button-sw-toggle"
              onClick={() => setSwRun(r => !r)}
            >
              {swRun ? <><Pause className="w-4 h-4" /> Pause</> : <><Play className="w-4 h-4" /> Start</>}
            </BrutalButton>
            {swRun && (
              <BrutalButton variant="ghost" className="px-4" onClick={() => setSwLaps(l => [...l, swMs])} data-testid="button-sw-lap">
                Lap
              </BrutalButton>
            )}
            {!swRun && swMs > 0 && (
              <BrutalButton variant="ghost" className="px-4" onClick={resetSw} data-testid="button-sw-reset">
                <RotateCcw className="w-4 h-4" />
              </BrutalButton>
            )}
          </div>

          {swLaps.length > 0 && (
            <div className="w-full bg-muted border-2 border-border rounded-sm p-3 max-h-36 overflow-y-auto custom-scrollbar">
              {[...swLaps].reverse().map((lap, i) => {
                const idx = swLaps.length - 1 - i;
                const split = idx === 0 ? lap : lap - swLaps[idx - 1];
                return (
                  <div key={idx} className="flex justify-between text-xs py-1.5 border-b border-border/30 last:border-0">
                    <span className="text-muted-foreground font-semibold uppercase tracking-widest">Lap {idx + 1}</span>
                    <div className="text-right">
                      <div className="font-display text-foreground tabular-nums">{fmtSW(lap)}</div>
                      <div className="text-[10px] text-muted-foreground">+{fmtSW(split)}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </BrutalCard>

      {/* ── Alarms ── */}
      <BrutalCard title="Workout Alarms">
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-xl border border-primary/20 bg-primary/5 px-3 py-2">
            <div className="flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${isOnline ? "bg-primary" : "bg-amber-400"}`} />
              <span className="text-[9px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                {isOnline ? "Alarm saved on this device" : "Offline mode · alarm still active"}
              </span>
            </div>
            <Bell className="h-3.5 w-3.5 text-primary" />
          </div>
          <div className="flex gap-2">
            <BrutalInput
              type="time"
              value={newTime}
              data-testid="input-alarm-time"
              onChange={(e: any) => setNewTime(e.target.value)}
              className="flex-1"
            />
            <BrutalButton onClick={addAlarm} variant="primary" disabled={!newTime} className="px-4 shrink-0" data-testid="button-alarm-add">
              <Plus className="w-4 h-4" />
            </BrutalButton>
          </div>

          {alarms.length === 0 ? (
            <div className="flex flex-col items-center py-5 gap-2 text-muted-foreground">
              <Bell className="w-6 h-6 opacity-30" />
              <span className="text-xs uppercase tracking-widest">No alarms set</span>
            </div>
          ) : (
            <div className="space-y-2">
              {alarms.map(alarm => (
                <div key={alarm.id} className="flex items-center justify-between bg-muted border-2 border-border rounded-sm px-2.5 py-1.5"
                  data-testid={`alarm-${alarm.id}`}>
                  <div className="flex items-center gap-2">
                    <AlarmClock className="w-3.5 h-3.5 text-primary shrink-0" />
                    <div>
                      <div className="font-display text-base text-foreground tabular-nums">{alarm.time}</div>
                      <div className="text-[9px] text-muted-foreground uppercase tracking-widest">{alarm.label}</div>
                    </div>
                  </div>
                  <button
                    onClick={() => setAlarms(a => a.filter(x => x.id !== alarm.id))}
                    className="text-muted-foreground hover:text-destructive transition-colors p-1"
                    data-testid={`delete-alarm-${alarm.id}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* AI Reminder */}
          <div className="border-t-2 border-border pt-3 mt-1">
            <ReminderCard setFeedback={setFeedback} />
          </div>
        </div>
      </BrutalCard>

    </div>
  );
}

function ReminderCard({ setFeedback }: { setFeedback: (s: string) => void }) {
  const mutation = useScheduleReminder();
  const [time, setTime] = useState("");
  return (
    <BrutalCard title="Reminder">
      <div className="space-y-2.5">
        <div>
          <label className="block text-[10px] font-semibold text-muted-foreground uppercase tracking-widest mb-1.5">Session Time</label>
          <BrutalInput type="time" value={time} onChange={(e: any) => setTime(e.target.value)} />
        </div>
        <BrutalButton
          className="w-full"
          variant="ghost"
          disabled={mutation.isPending || !time}
          onClick={() => mutation.mutate({ userId: USER_ID, workoutTime: time }, { onSuccess: d => setFeedback(d.feedback) })}
        >
          <Clock className="w-4 h-4" />
          {mutation.isPending ? "Scheduling…" : "Set Reminder"}
        </BrutalButton>
      </div>
    </BrutalCard>
  );
}

// ─── Food Tab ─────────────────────────────────────────────────────────────────

function FoodTab({ setFeedback }: { setFeedback: (s: string) => void }) {
  const photoMutation = useAnalyzePhoto();
  const { data: user } = useUser(USER_ID);
  const [preview, setPreview] = useState<string | null>(null);
  const [result, setResult] = useState<{ food: string; calories: number; protein: number; carbs: number; fat: number; feedback: string } | null>(null);
  const [error, setError] = useState<{ type: "rate_limit" | "overloaded" | "generic"; image?: string } | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualForm, setManualForm] = useState({
    food: "",
    calories: "",
    protein: "",
    carbs: "",
    fat: "",
  });
  const { data: dailyMeals = [], isError: mealsFailed } = useMeals();
  // Calculate today's calories
  const today = new Date().toLocaleDateString("en-CA");
  const todayMeals = dailyMeals.filter((m) => new Date(m.eatenAt).toLocaleDateString("en-CA") === today);
  const totalCalories = todayMeals.reduce((sum, m) => sum + m.calories, 0);
  const totalProtein = todayMeals.reduce((sum, m) => sum + m.protein, 0);
  const totalCarbs = todayMeals.reduce((sum, m) => sum + m.carbs, 0);
  const totalFat = todayMeals.reduce((sum, m) => sum + m.fat, 0);
  const dailyGoal = user?.goals?.caloriesDaily || 3000;
  const caloriePercent = Math.min((totalCalories / dailyGoal) * 100, 100);

  const addMealToTracker = (food: string, calories: number, protein: number, carbs: number, fat: number) => {
    mealRequest("POST", "", { food, calories, protein, carbs, fat })
      .then(() => { void refreshMeals(); setFeedback("Meal added to your nutrition report."); })
      .catch(() => setFeedback("That meal wasn’t saved. Check your connection and add it again."));
  };

  const compressImage = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        const MAX = 1024;
        let { width, height } = img;
        if (width > MAX || height > MAX) {
          const ratio = Math.min(MAX / width, MAX / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d")!.drawImage(img, 0, 0, width, height);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = reject;
      img.src = url;
    });

  const handlePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const b64 = await compressImage(file);
      setPreview(b64);
      setResult(null);
      photoMutation.mutate({ userId: USER_ID, image: b64 }, {
        onSuccess: (d) => { setResult(d); setFeedback(d.feedback); },
        onError: (err: any) => {
          if (err?.status === 422) {
            setPreview(null);
            setFeedback("No food found in that photo. Try another, or add the meal manually.");
          } else if (err?.status === 429) {
            setError({ type: "rate_limit" });
          } else {
            setError({ type: "overloaded", image: b64 });
          }
        },
      });
    } catch {
      setError({ type: "generic" });
    }
  };

  const retryWithSameImage = (b64: string) => {
    setError(null);
    photoMutation.mutate({ userId: USER_ID, image: b64 }, {
      onSuccess: (d) => { setResult(d); setFeedback(d.feedback); },
      onError: (err: any) => {
        if (err?.status === 422) {
            setPreview(null);
            setFeedback("No food found in that photo. Try another, or add the meal manually.");
          } else if (err?.status === 429) {
          setError({ type: "rate_limit" });
        } else {
          setError({ type: "overloaded", image: b64 });
        }
      },
    });
  };

  const reset = () => { setPreview(null); setResult(null); setError(null); };

  const updateManualField = (field: keyof typeof manualForm, value: string) => {
    setManualForm((current) => ({ ...current, [field]: value }));
  };

  const saveManualMeal = () => {
    const food = manualForm.food.trim();
    const calories = Number(manualForm.calories);
    const protein = Number(manualForm.protein);
    const carbs = Number(manualForm.carbs);
    const fat = Number(manualForm.fat);

    if (!food || !Number.isFinite(calories) || calories < 0 || !Number.isFinite(protein) || protein < 0 ||
      !Number.isFinite(carbs) || carbs < 0 || !Number.isFinite(fat) || fat < 0) {
      return;
    }

    const manualResult = {
      food,
      calories,
      protein,
      carbs,
      fat,
      feedback: "Manual meal entry saved. Keep tracking your nutrition.",
    };

    setPreview(null);
    setError(null);
    setResult(manualResult);
    addMealToTracker(food, calories, protein, carbs, fat);
    setManualOpen(false);
  };

  return (
    <div className="p-3 space-y-3">
      <input type="file" accept="image/*" capture="environment" className="hidden" id="meal-input" onChange={handlePhoto} />


      {/* Daily Intake Tracker */}
      {!preview && !result && <div className="border-2 border-border bg-card rounded-sm p-3">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-1.5">
            <FireIcon className="w-3.5 h-3.5 text-primary" />
            <div className="font-display text-xs font-bold uppercase">Daily Intake</div>
          </div>
          <div className="text-[10px] text-muted-foreground">{todayMeals.length} meals</div>
        </div>
        <div className="mb-2">
          <div className="w-full h-1.5 bg-border rounded-full overflow-hidden">
            <motion.div
              className="h-full bg-primary"
              initial={{ width: 0 }}
              animate={{ width: `${caloriePercent}%` }}
              transition={{ duration: 0.5 }}
            />
          </div>
        </div>
        <div className="flex items-baseline justify-between">
          <div>
            <div className="font-display text-lg font-bold text-primary">{totalCalories}</div>
            <div className="text-[9px] uppercase text-muted-foreground">Calories</div>
          </div>
          <div className="text-center">
            <div className="font-display text-lg font-bold text-foreground">{totalProtein}g</div>
            <div className="text-[9px] uppercase text-muted-foreground">Protein</div>
          </div>
          <div className="text-right">
            <div className="font-display text-xs font-bold text-foreground">
              {Math.max(dailyGoal - totalCalories, 0)} left
            </div>
            <div className="text-[9px] uppercase text-muted-foreground">of {dailyGoal}</div>
          </div>
        </div>
        <div className="mt-1 text-[10px] text-muted-foreground">
          Carbs {totalCarbs}g · Fat {totalFat}g · Photo values are estimates
        </div>
        {mealsFailed && <div className="text-[10px] text-destructive">Couldn’t load your meals.</div>}
        {todayMeals.length > 0 && <MealList meals={todayMeals} onError={setFeedback} />}
      </div>}

      {/* Camera trigger */}
      {!preview && !result && (
        <>
          {!manualOpen && (
            <button
              onClick={() => document.getElementById("meal-input")?.click()}
              className="w-full border border-dashed border-border hover:border-primary rounded-xl py-8 flex flex-col items-center justify-center gap-2.5 text-muted-foreground hover:text-primary transition-all active:scale-[0.98]"
            >
              <div className="w-11 h-11 border border-current rounded-xl flex items-center justify-center">
                <Utensils className="w-5 h-5" />
              </div>
              <div>
                <div className="font-display text-sm uppercase tracking-widest">Scan Your Meal</div>
                <div className="text-[10px] text-muted-foreground mt-0.5 text-center">AI identifies food & calculates nutrition</div>
              </div>
            </button>
          )}

          {manualOpen ? (
            <BrutalCard title="Manual Entry" accent>
              <div className="space-y-3">
                <div>
                  <label className="mb-1.5 block text-[9px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                    Food or Meal
                  </label>
                  <BrutalInput
                    value={manualForm.food}
                    onChange={(event) => updateManualField("food", event.target.value)}
                    placeholder="e.g. Ugali, chicken & greens"
                    autoFocus
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {([
                    ["calories", "Calories", "e.g. 825"],
                    ["protein", "Protein (g)", "e.g. 44"],
                    ["carbs", "Carbs (g)", "e.g. 120"],
                    ["fat", "Fat (g)", "e.g. 28"],
                  ] as const).map(([field, label, placeholder]) => (
                    <div key={field}>
                      <label className="mb-1.5 block text-[9px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                        {label}
                      </label>
                      <BrutalInput
                        type="number"
                        min="0"
                        inputMode="decimal"
                        value={manualForm[field]}
                        onChange={(event) => updateManualField(field, event.target.value)}
                        placeholder={placeholder}
                      />
                    </div>
                  ))}
                </div>

                <div className="flex gap-2 pt-1">
                  <BrutalButton
                    type="button"
                    variant="ghost"
                    className="flex-1"
                    onClick={() => setManualOpen(false)}
                  >
                    Cancel
                  </BrutalButton>
                  <BrutalButton
                    type="button"
                    variant="accent"
                    className="flex-1"
                    onClick={saveManualMeal}
                    disabled={!manualForm.food.trim() || !manualForm.calories || !manualForm.protein || !manualForm.carbs || !manualForm.fat}
                  >
                    Save Meal
                  </BrutalButton>
                </div>
              </div>
            </BrutalCard>
          ) : (
            <button
              type="button"
              onClick={() => setManualOpen(true)}
              className="w-full border border-border bg-card text-primary rounded-xl py-3 font-display text-[10px] font-bold uppercase tracking-[0.16em] hover:border-primary transition-colors"
            >
              Enter Details Manually
            </button>
          )}
        </>
      )}

      {/* Preview */}
      {(preview || result) && (
        <div className="space-y-2.5">
          {preview && (
            <div className="relative border border-border rounded-xl overflow-hidden">
              <img src={preview} alt="Meal" className="w-full aspect-[1.78] object-cover" />
              {photoMutation.isPending && (
                <div className="absolute inset-0 bg-black/75 flex flex-col items-center justify-center gap-3">
                  <motion.div
                    className="absolute top-0 left-0 w-full h-0.5 bg-primary shadow-[0_0_10px_hsl(var(--primary))]"
                    animate={{ top: ["0%", "100%", "0%"] }}
                    transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
                  />
                  <motion.div
                    animate={{ rotate: 360 }}
                    transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
                    className="w-7 h-7 border-2 border-primary border-t-transparent rounded-full"
                  />
                  <span className="font-display text-primary text-xs uppercase tracking-widest">Analyzing…</span>
                </div>
              )}
            </div>
          )}

          {result && (() => {
            const proteinTarget = Math.round(dailyGoal * 0.05);
            const carbsTarget = Math.round(dailyGoal * 0.0763);
            const fatTarget = Math.round(dailyGoal * 0.0277);
            const calorieProgress = Math.min(result.calories / 1200, 1);
            const proteinProgress = Math.min(result.protein / proteinTarget, 1);
            const carbsProgress = Math.min(result.carbs / carbsTarget, 1);
            const fatProgress = Math.min(result.fat / fatTarget, 1);
            const lowProtein = /protein low/i.test(result.feedback);

            const macroRows = [
              { label: "Protein", value: result.protein, target: proteinTarget, progress: proteinProgress, color: "bg-primary" },
              { label: "Carbs", value: result.carbs, target: carbsTarget, progress: carbsProgress, color: "bg-blue-500" },
              { label: "Fat", value: result.fat, target: fatTarget, progress: fatProgress, color: "bg-purple-500" },
            ];

            return (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-2.5">
                {/* Detected food — intentionally outside the report card, as in the reference */}
                <div className="px-0.5">
                  <div className="text-[9px] font-semibold text-primary uppercase tracking-[0.18em] mb-1">Detected Food</div>
                  <div className="font-display text-[17px] leading-[1.2] font-bold text-foreground capitalize">
                    {result.food}
                  </div>
                </div>

                {/* Nutrition report */}
                <div className="border border-border bg-card rounded-2xl p-3 shadow-[0_8px_24px_hsl(200_80%_12%_/_0.2)]">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="font-display text-[9px] font-bold uppercase tracking-[0.16em] text-foreground">
                      ATHLYT <span className="text-primary">//</span> Nutrition Report
                    </div>
                    <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[8px] font-display font-bold uppercase text-primary whitespace-nowrap">
                      Meal Logged
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="relative w-[76px] h-[76px] shrink-0">
                      <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                        <circle cx="50" cy="50" r="38" fill="none" stroke="hsl(220 28% 18%)" strokeWidth="8" />
                        <circle
                          cx="50" cy="50" r="38" fill="none" stroke="hsl(var(--primary))" strokeWidth="8"
                          strokeDasharray={`${2 * Math.PI * 38}`}
                          strokeDashoffset={`${2 * Math.PI * 38 * (1 - calorieProgress)}`}
                          strokeLinecap="round"
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center">
                        <span className="font-display text-[17px] font-bold text-foreground leading-none">{result.calories}</span>
                        <span className="text-[7px] uppercase tracking-widest text-muted-foreground mt-1">kcal</span>
                      </div>
                    </div>

                    <div className="flex-1 min-w-0 space-y-2">
                      {macroRows.map((macro) => (
                        <div key={macro.label} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[10px]">
                            <span className="flex items-center gap-1.5 text-muted-foreground">
                              <span className={`w-1.5 h-1.5 rounded-full ${macro.color}`} />
                              {macro.label}
                            </span>
                            <span className="font-display font-bold text-foreground">
                              {macro.value}g <span className="text-[8px] font-sans font-normal text-muted-foreground">/{macro.target}g</span>
                            </span>
                          </div>
                          <div className="h-1 rounded-full bg-border overflow-hidden">
                            <div className={`h-full rounded-full ${macro.color}`} style={{ width: `${macro.progress * 100}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Coach note */}
                <div className="border border-border bg-card rounded-2xl p-3">
                  <div className="flex items-center gap-1.5 mb-1.5">
                    <MessageCircle className="w-3.5 h-3.5 text-primary" />
                    <div className="font-display text-[9px] font-bold uppercase tracking-[0.16em] text-primary">Coach Note</div>
                  </div>
                  <p className="text-[11px] leading-[1.45] text-foreground">
                    {lowProtein ? (
                      <>No excuses: <span className="font-semibold text-primary">Protein low ({result.protein}g)</span> — you&apos;re short; add eggs, chicken, or shake.</>
                    ) : result.feedback}
                  </p>
                </div>
              </motion.div>
            );
          })()}

          {error && (
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="space-y-3">
              {error.type === "rate_limit" ? (
                <div className="border-2 border-yellow-500/60 bg-yellow-500/10 rounded-sm p-4 text-center space-y-2">
                  <div className="text-2xl">⚠️</div>
                  <div className="font-display text-sm font-bold uppercase text-yellow-500 tracking-widest">Limit Exceeded</div>
                  <p className="text-xs text-muted-foreground">You've hit the AI scan limit. Please wait a moment before trying again.</p>
                </div>
              ) : (
                <div className="border-2 border-destructive/60 bg-destructive/10 rounded-sm p-4 text-center space-y-3">
                  <div className="text-2xl">📡</div>
                  <div className="font-display text-sm font-bold uppercase text-destructive tracking-widest">AI Busy</div>
                  <p className="text-xs text-muted-foreground">The AI is overloaded right now. Retry with the same photo.</p>
                  {error.image && (
                    <button
                      onClick={() => retryWithSameImage(error.image!)}
                      disabled={photoMutation.isPending}
                      className="w-full border-2 border-primary bg-primary text-white py-2.5 text-sm font-display font-bold uppercase rounded-sm hover:bg-primary/90 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                      {photoMutation.isPending ? (
                        <><motion.div animate={{ rotate: 360 }} transition={{ duration: 1, repeat: Infinity, ease: "linear" }} className="w-4 h-4 border-2 border-white border-t-transparent rounded-full" /> Retrying…</>
                      ) : (
                        <><RotateCcw className="w-4 h-4" /> Retry</>
                      )}
                    </button>
                  )}
                </div>
              )}
            </motion.div>
          )}

          <BrutalButton
            variant="ghost"
            className="w-full border-primary text-primary"
            onClick={() => { reset(); setTimeout(() => document.getElementById("meal-input")?.click(), 80); }}
            disabled={photoMutation.isPending}
          >
            <Utensils className="w-3.5 h-3.5" />
            {photoMutation.isPending ? "Scanning…" : "Scan Another"}
          </BrutalButton>
        </div>
      )}
    </div>
  );
}

// ─── Settings Tab ─────────────────────────────────────────────────────────────

type ShopProduct = {
  id: string;
  name: string;
  type: string;
  description: string;
  detail: string;
  icon: "watch" | "sensor" | "strap";
  accent: string;
};

const ATHLYT_WEARABLES: ShopProduct[] = [
  {
    id: "pulse-band",
    name: "ATHLYT Pulse Band",
    type: "Performance wearable",
    description: "Track your training intensity, recovery, and daily movement.",
    detail: "A lightweight training band designed for all-day wear and focused workouts.",
    icon: "watch",
    accent: "from-cyan-500/20 to-blue-500/5",
  },
  {
    id: "core-sensor",
    name: "ATHLYT Core Sensor",
    type: "Training sensor",
    description: "Real-time movement data for smarter reps and better form.",
    detail: "A compact sensor concept for strength sessions, rep tracking, and coaching feedback.",
    icon: "sensor",
    accent: "from-blue-500/20 to-purple-500/5",
  },
  {
    id: "recovery-strap",
    name: "ATHLYT Recovery Strap",
    type: "Recovery wearable",
    description: "Keep recovery visible between hard sessions.",
    detail: "A minimal recovery companion that keeps your readiness and consistency in view.",
    icon: "strap",
    accent: "from-purple-500/20 to-cyan-500/5",
  },
];

function ShopProductIcon({ icon }: { icon: ShopProduct["icon"] }) {
  if (icon === "watch") return <Watch className="w-12 h-12 text-primary" strokeWidth={1.3} />;
  if (icon === "sensor") return <Bluetooth className="w-12 h-12 text-accent" strokeWidth={1.3} />;
  return <ShieldCheck className="w-12 h-12 text-purple-400" strokeWidth={1.3} />;
}

function ShopTab() {
  const [cart, setCart] = useState<Record<string, number>>({});
  const [selected, setSelected] = useState<ShopProduct | null>(null);
  const [cartOpen, setCartOpen] = useState(false);

  const itemCount = Object.values(cart).reduce((sum, quantity) => sum + quantity, 0);
  const cartProducts = ATHLYT_WEARABLES.filter((product) => cart[product.id]);

  const addToCart = (productId: string) => {
    setCart((current) => ({ ...current, [productId]: (current[productId] || 0) + 1 }));
  };

  const changeQuantity = (productId: string, delta: number) => {
    setCart((current) => {
      const next = Math.max((current[productId] || 0) + delta, 0);
      const updated = { ...current };
      if (next === 0) delete updated[productId];
      else updated[productId] = next;
      return updated;
    });
  };

  return (
    <div className="p-3 space-y-3">
      <div className="flex items-end justify-between gap-3 pt-1">
        <div>
          <div className="text-[9px] font-semibold uppercase tracking-[0.2em] text-primary">ATHLYT Supply</div>
          <h1 className="font-display text-2xl font-bold uppercase tracking-[0.08em] text-foreground">Shop</h1>
        </div>
        <button
          onClick={() => setCartOpen(true)}
          className="relative flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-primary hover:border-primary transition-colors"
          aria-label={`Open bag with ${itemCount} items`}
          data-testid="button-open-shop-cart"
        >
          <ShoppingBag className="w-4 h-4" />
          <span className="font-display text-[10px] font-bold uppercase tracking-wider">Bag</span>
          {itemCount > 0 && (
            <span className="absolute -right-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-slate-950">
              {itemCount}
            </span>
          )}
        </button>
      </div>

      <div className="relative overflow-hidden rounded-2xl border border-primary/25 bg-gradient-to-br from-[#0b2b43] via-card to-card p-4">
        <div className="absolute -right-8 -top-10 h-36 w-36 rounded-full bg-primary/10 blur-2xl" />
        <div className="relative">
          <div className="mb-2 flex items-center gap-2">
            <Watch className="w-4 h-4 text-primary" />
            <span className="font-display text-[10px] font-bold uppercase tracking-[0.18em] text-primary">Wearables</span>
          </div>
          <h2 className="max-w-[260px] font-display text-xl font-bold uppercase leading-tight text-foreground">
            Equip your edge.
          </h2>
          <p className="mt-2 max-w-[290px] text-xs leading-relaxed text-muted-foreground">
            ATHLYT gear is being prepared for athletes who want every session measured.
          </p>
          <div className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-[9px] font-display font-bold uppercase tracking-wider text-primary">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" />
            Early access opening soon
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between px-0.5">
        <div className="font-display text-[10px] font-bold uppercase tracking-[0.18em] text-foreground">Featured gear</div>
        <div className="text-[9px] uppercase tracking-widest text-muted-foreground">ATHLYT / 001</div>
      </div>

      <div className="space-y-2.5">
        {ATHLYT_WEARABLES.map((product) => (
          <div key={product.id} className={`rounded-2xl border border-border bg-gradient-to-br ${product.accent} p-3.5`}>
            <button
              onClick={() => setSelected(product)}
              className="flex w-full items-center gap-3 text-left"
              data-testid={`button-view-product-${product.id}`}
            >
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-border bg-background/50">
                <ShopProductIcon icon={product.icon} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[9px] font-semibold uppercase tracking-[0.16em] text-primary">{product.type}</div>
                <div className="mt-1 font-display text-base font-bold uppercase leading-tight text-foreground">{product.name}</div>
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{product.description}</p>
                <div className="mt-2 text-[9px] font-display font-bold uppercase tracking-wider text-primary">View details →</div>
              </div>
            </button>
            <div className="mt-3 flex items-center justify-between border-t border-border/70 pt-3">
              <span className="font-display text-xs font-bold uppercase tracking-wider text-muted-foreground">Price TBA</span>
              <button
                onClick={() => addToCart(product.id)}
                className="rounded-xl border border-primary bg-primary/10 px-3 py-2 font-display text-[9px] font-bold uppercase tracking-wider text-primary hover:bg-primary hover:text-slate-950 transition-colors"
                data-testid={`button-add-product-${product.id}`}
              >
                Add to Bag
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-border bg-card/70 p-3 text-center">
        <div className="font-display text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">Store setup in progress</div>
        <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
          Product pricing, sizes, shipping, and checkout will be added when the wearable lineup is finalized.
        </p>
      </div>

      <AnimatePresence>
        {selected && (
          <motion.div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSelected(null)}
          >
            <motion.div
              className="w-full max-w-[430px] rounded-2xl border border-primary/40 bg-card p-4"
              initial={{ y: 30, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 30, opacity: 0 }}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[9px] font-semibold uppercase tracking-[0.18em] text-primary">{selected.type}</div>
                  <div className="mt-1 font-display text-xl font-bold uppercase text-foreground">{selected.name}</div>
                </div>
                <button onClick={() => setSelected(null)} className="text-muted-foreground hover:text-foreground" aria-label="Close product details">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className={`my-4 flex h-36 items-center justify-center rounded-xl border border-border bg-gradient-to-br ${selected.accent}`}>
                <ShopProductIcon icon={selected.icon} />
              </div>
              <p className="text-sm leading-relaxed text-foreground/80">{selected.detail}</p>
              <div className="mt-4 flex items-center justify-between gap-3">
                <span className="font-display text-sm font-bold uppercase tracking-wider text-muted-foreground">Price TBA</span>
                <BrutalButton variant="accent" size="sm" onClick={() => { addToCart(selected.id); setSelected(null); }}>
                  <ShoppingBag className="w-3.5 h-3.5" /> Add to Bag
                </BrutalButton>
              </div>
            </motion.div>
          </motion.div>
        )}
        {cartOpen && (
          <motion.div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setCartOpen(false)}
          >
            <motion.div
              className="w-full max-w-[430px] rounded-2xl border border-primary/40 bg-card p-4"
              initial={{ y: 30, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 30, opacity: 0 }}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <div className="font-display text-base font-bold uppercase tracking-[0.14em] text-primary">Your Bag</div>
                <button onClick={() => setCartOpen(false)} className="text-muted-foreground hover:text-foreground" aria-label="Close shopping bag">
                  <X className="w-5 h-5" />
                </button>
              </div>
              {cartProducts.length === 0 ? (
                <div className="py-8 text-center">
                  <ShoppingBag className="mx-auto h-8 w-8 text-muted-foreground/50" />
                  <div className="mt-2 font-display text-xs font-bold uppercase tracking-wider text-muted-foreground">Your bag is empty</div>
                </div>
              ) : (
                <>
                  <div className="mt-4 space-y-2">
                    {cartProducts.map((product) => (
                      <div key={product.id} className="flex items-center gap-3 rounded-xl border border-border bg-muted p-2.5">
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-background">
                          <ShopProductIcon icon={product.icon} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-display text-[10px] font-bold uppercase text-foreground">{product.name}</div>
                          <div className="text-[9px] uppercase tracking-widest text-muted-foreground">Price TBA</div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button onClick={() => changeQuantity(product.id, -1)} className="rounded-md border border-border p-1 text-muted-foreground hover:text-primary" aria-label={`Remove one ${product.name}`}>
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="w-5 text-center font-display text-xs text-foreground">{cart[product.id]}</span>
                          <button onClick={() => changeQuantity(product.id, 1)} className="rounded-md border border-border p-1 text-muted-foreground hover:text-primary" aria-label={`Add one ${product.name}`}>
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-4 rounded-xl border border-primary/20 bg-primary/5 p-3 text-center">
                    <div className="font-display text-[10px] font-bold uppercase tracking-wider text-primary">Checkout coming soon</div>
                    <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">We’ll enable ordering once pricing, stock, shipping, and payment details are confirmed.</p>
                  </div>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function ProfileSheet({ user, onClose, onLogout }: { user: any; onClose: () => void; onLogout: () => void }) {
  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        className="max-h-[92vh] w-full max-w-[430px] overflow-y-auto rounded-t-2xl border border-primary/30 bg-background"
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 40, opacity: 0 }}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <UserRound className="h-4 w-4 text-primary" />
            <span className="font-display text-xs font-bold uppercase tracking-[0.16em] text-primary">Athlete Profile</span>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground" aria-label="Close profile">
            <X className="h-5 w-5" />
          </button>
        </div>
        <SettingsTab user={user} onLogout={onLogout} />
      </motion.div>
    </motion.div>
  );
}

const PROFILE_PROTOCOLS = [
  { value: "Strict", label: "Strict", description: "Direct and no-nonsense" },
  { value: "Strategic", label: "Strategic", description: "Balanced and focused" },
  { value: "Emotional", label: "Emotional", description: "Warm and encouraging" },
  { value: "Hybrid", label: "Hybrid", description: "Adaptive coaching" },
] as const;

const PROFILE_GOALS = [
  { value: "bulk", label: "Build" },
  { value: "cut", label: "Cut" },
  { value: "maintain", label: "Maintain" },
] as const;

function SettingsTab({ user, onLogout }: { user: any; onLogout: () => void }) {
  const updateUser = useUpdateUser(USER_ID);
  const [editing, setEditing] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [draft, setDraft] = useState(() => ({
    username: user.username || "",
    coachMode: user.coachMode || "Hybrid",
    level: user.level || "beginner",
    goal: user.goals?.type || "bulk",
    caloriesDaily: String(user.goals?.caloriesDaily || 3000),
    proteinTarget: String(user.goals?.proteinTarget || 180),
  }));

  useEffect(() => {
    setDraft({
      username: user.username || "",
      coachMode: user.coachMode || "Hybrid",
      level: user.level || "beginner",
      goal: user.goals?.type || "bulk",
      caloriesDaily: String(user.goals?.caloriesDaily || 3000),
      proteinTarget: String(user.goals?.proteinTarget || 180),
    });
  }, [user]);

  const saveSettings = async () => {
    const username = draft.username.trim();
    const caloriesDaily = Number(draft.caloriesDaily);
    const proteinTarget = Number(draft.proteinTarget);

    if (username.length < 2 || !Number.isInteger(caloriesDaily) || !Number.isInteger(proteinTarget)) {
      setSaveMessage("Enter a valid name and whole-number nutrition targets.");
      return;
    }
    if (caloriesDaily < 1200 || caloriesDaily > 10000 || proteinTarget < 20 || proteinTarget > 500) {
      setSaveMessage("Targets must be between 1,200–10,000 calories and 20–500g protein.");
      return;
    }

    setSaveMessage(null);
    try {
      await updateUser.mutateAsync({
        username,
        coachMode: draft.coachMode as "Strict" | "Strategic" | "Emotional" | "Hybrid",
        level: draft.level as "beginner" | "intermediate",
        goals: {
          type: draft.goal as "bulk" | "cut" | "maintain",
          caloriesDaily,
          proteinTarget,
        },
      });
      setEditing(false);
      setSaveMessage("Profile settings saved.");
    } catch {
      setSaveMessage("Could not save your settings. Try again.");
    }
  };

  return (
    <div className="space-y-3 p-3">
      {/* Custom athlete profile */}
      <div className="relative overflow-hidden rounded-3xl border border-primary/30 bg-gradient-to-br from-[#123b59] via-card to-card p-5 shadow-[0_16px_40px_hsl(200_80%_15%_/_0.28)]">
        <div className="absolute -right-10 -top-12 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />
        <div className="relative">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/60 bg-primary/10 text-lg font-display font-bold text-primary shadow-[0_0_24px_hsl(188_100%_53%_/_0.18)]">
                {(user.username || "A").slice(0, 1).toUpperCase()}
              </div>
              <div>
                <div className="text-[9px] font-semibold uppercase tracking-[0.2em] text-primary">ATHLYT ID / {user.id}</div>
                <div className="mt-1 font-display text-xl font-bold uppercase tracking-[0.06em] text-foreground">{user.username}</div>
                <div className="mt-0.5 text-[10px] uppercase tracking-[0.16em] text-muted-foreground">Athlete profile</div>
              </div>
            </div>
            <div className="rounded-full border border-primary/30 bg-primary/10 px-2 py-1 text-[9px] font-display font-bold uppercase tracking-wider text-primary">
              Active
            </div>
          </div>
          <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-3">
            <div>
              <div className="text-[9px] uppercase tracking-[0.16em] text-muted-foreground">Current protocol</div>
              <div className="mt-1 font-display text-sm font-bold uppercase text-foreground">{user.coachMode}</div>
            </div>
            <div className="text-right">
              <div className="text-[9px] uppercase tracking-[0.16em] text-muted-foreground">Training streak</div>
              <div className="mt-1 font-display text-sm font-bold uppercase text-primary">{user.streak} days</div>
            </div>
          </div>
        </div>
      </div>

      {/* Profile overview */}
      <div className="grid grid-cols-2 gap-2">
        {[
          { label: "Level", value: user.level || "Beginner", tone: "text-primary" },
          { label: "Goal", value: user.goals?.type || "Bulk", tone: "text-accent" },
          { label: "Daily calories", value: `${user.goals?.caloriesDaily || 3000}`, tone: "text-foreground" },
          { label: "Protein target", value: `${user.goals?.proteinTarget || 180}g`, tone: "text-foreground" },
        ].map(({ label, value, tone }) => (
          <div key={label} className="min-h-[74px] rounded-2xl border border-border bg-card p-3.5">
            <div className="mb-1 text-[9px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{label}</div>
            <div className={`font-display text-base font-bold uppercase ${tone}`}>{value}</div>
          </div>
        ))}
      </div>

      {/* Settings controls */}
      <div className="rounded-2xl border border-border bg-card">
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div>
            <div className="font-display text-xs font-bold uppercase tracking-[0.16em] text-primary">Profile settings</div>
            <div className="mt-1 text-[10px] text-muted-foreground">Adjust your ATHLYT coaching experience</div>
          </div>
          <button
            onClick={() => { setEditing((current) => !current); setSaveMessage(null); }}
            className="rounded-xl border border-primary/50 bg-primary/10 px-3 py-2 font-display text-[9px] font-bold uppercase tracking-wider text-primary transition-colors hover:bg-primary hover:text-slate-950"
            data-testid="button-edit-profile-settings"
          >
            {editing ? "Close" : "Edit"}
          </button>
        </div>

        {editing && (
          <div className="space-y-4 p-4">
            <label className="block">
              <span className="mb-1.5 block text-[9px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Display name</span>
              <BrutalInput
                value={draft.username}
                onChange={(event) => setDraft((current) => ({ ...current, username: event.target.value }))}
                maxLength={40}
                data-testid="input-profile-username"
              />
            </label>

            <div>
              <div className="mb-2 text-[9px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Coaching protocol</div>
              <div className="grid grid-cols-2 gap-2">
                {PROFILE_PROTOCOLS.map((protocol) => (
                  <button
                    key={protocol.value}
                    onClick={() => setDraft((current) => ({ ...current, coachMode: protocol.value }))}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      draft.coachMode === protocol.value
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-muted text-muted-foreground hover:border-primary/50"
                    }`}
                    data-testid={`button-protocol-${protocol.value.toLowerCase()}`}
                  >
                    <div className="font-display text-[10px] font-bold uppercase tracking-wider">{protocol.label}</div>
                    <div className="mt-1 text-[9px] leading-relaxed">{protocol.description}</div>
                  </button>
                ))}
              </div>
            </div>

            <label className="block">
              <span className="mb-1.5 block text-[9px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Experience level</span>
              <select
                value={draft.level}
                onChange={(event) => setDraft((current) => ({ ...current, level: event.target.value }))}
                className="w-full rounded-xl border border-border bg-muted px-3 py-2.5 text-sm font-medium text-foreground outline-none transition-colors focus:border-primary"
                data-testid="select-profile-level"
              >
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
              </select>
            </label>

            <div>
              <div className="mb-2 text-[9px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Primary goal</div>
              <div className="grid grid-cols-3 gap-2">
                {PROFILE_GOALS.map((goal) => (
                  <button
                    key={goal.value}
                    onClick={() => setDraft((current) => ({ ...current, goal: goal.value }))}
                    className={`rounded-xl border px-2 py-2.5 font-display text-[9px] font-bold uppercase tracking-wider transition-colors ${
                      draft.goal === goal.value
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-muted text-muted-foreground hover:border-primary/50"
                    }`}
                    data-testid={`button-goal-${goal.value}`}
                  >
                    {goal.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label>
                <span className="mb-1.5 block text-[9px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Daily calories</span>
                <BrutalInput
                  type="number"
                  min={800}
                  max={10000}
                  value={draft.caloriesDaily}
                  onChange={(event) => setDraft((current) => ({ ...current, caloriesDaily: event.target.value }))}
                  data-testid="input-profile-calories"
                />
              </label>
              <label>
                <span className="mb-1.5 block text-[9px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Protein / day</span>
                <BrutalInput
                  type="number"
                  min={20}
                  max={500}
                  value={draft.proteinTarget}
                  onChange={(event) => setDraft((current) => ({ ...current, proteinTarget: event.target.value }))}
                  data-testid="input-profile-protein"
                />
              </label>
            </div>

            {saveMessage && (
              <div className={`rounded-xl border px-3 py-2 text-[10px] leading-relaxed ${saveMessage.includes("saved") ? "border-primary/30 bg-primary/10 text-primary" : "border-destructive/40 bg-destructive/10 text-destructive"}`}>
                {saveMessage}
              </div>
            )}
            <BrutalButton onClick={saveSettings} disabled={updateUser.isPending} className="w-full" data-testid="button-save-profile-settings">
              {updateUser.isPending ? "Saving…" : "Save settings"}
            </BrutalButton>
          </div>
        )}
      </div>

      {saveMessage && !editing && (
        <div className="rounded-xl border border-primary/30 bg-primary/10 px-3 py-2 text-[10px] text-primary">{saveMessage}</div>
      )}

      <AccountBox hasPassword={!!user.hasPassword} username={user.username} />
      {user.hasPassword && (
      <button
        onClick={() => { void signOut(); }}
        className="flex w-full items-center justify-center gap-2 rounded-2xl border border-destructive/50 bg-destructive/10 px-4 py-3 font-display text-xs font-bold uppercase tracking-[0.14em] text-destructive transition-colors hover:bg-destructive hover:text-white"
        data-testid="button-logout"
      >
        <Activity className="h-4 w-4" />
        Log out
      </button>
      )}
      <div className="pb-2 text-center text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
        Your settings apply to future coaching and plan generation
      </div>
    </div>
  );
}
