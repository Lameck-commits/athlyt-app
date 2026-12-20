// Days are counted in the user's time zone. Weekdays missing from the plan are rest
// days: they extend a live streak automatically. A missed plan day resets it to 0.
// With no plan, every day is a training day.
type StreakUser = { streak: number; lastWorkout: Date | null; lastWorkoutDate: string | null; workoutPlan?: unknown };

export function dateKey(timeZone = "UTC", date = new Date()): string {
  const format = (zone: string) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
  try { return format(timeZone); } catch { return format("UTC"); }
}

export function timeZoneOf(cookie = "") {
  return cookie.match(/(?:^|;\s*)athlyt_tz=([A-Za-z0-9_+\-/]+)/)?.[1] ?? "UTC";
}

function daysSince(user: StreakUser, today: string, zone: string) {
  const last = user.lastWorkoutDate || (user.lastWorkout ? dateKey(zone, user.lastWorkout) : null);
  return last ? Math.round((Date.parse(today) - Date.parse(last)) / 86_400_000) : null;
}

const DAY = 86_400_000;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const weekdayOf = (key: string) => WEEKDAYS[new Date(Date.parse(key)).getUTCDay()];
export const addDays = (key: string, n: number) => new Date(Date.parse(key) + n * DAY).toISOString().slice(0, 10);

function isRestDay(user: StreakUser, key: string) {
  const days = Object.keys((user.workoutPlan as object | null) ?? {});
  return days.length > 0 && !days.includes(weekdayOf(key));
}

// What to show now. Today's training day isn't missed until it's over.
export function currentStreak(user: StreakUser, today: string, zone = "UTC") {
  const gap = daysSince(user, today, zone);
  if (gap === null) return user.streak;
  let streak = user.streak;
  for (let back = gap - 1; back >= 0 && streak > 0; back--) {
    const day = addDays(today, -back);
    if (isRestDay(user, day)) streak++;
    else if (back > 0) streak = 0;
  }
  return streak;
}

export function nextStreak(user: StreakUser, today: string, zone = "UTC") {
  const gap = daysSince(user, today, zone);
  const current = currentStreak(user, today, zone);
  // gap < 0 happens after travelling west: never reset or count twice.
  if (gap !== null && gap <= 0) return { streak: current, alreadyLogged: true };
  // A rest day has already been counted by currentStreak.
  const counted = isRestDay(user, today) && current > 0;
  return { streak: counted ? current : current + 1, alreadyLogged: false };
}
