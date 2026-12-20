import { Capacitor } from "@capacitor/core";
import { LocalNotifications, type LocalNotificationSchema } from "@capacitor/local-notifications";

type Alarm = { id: string; time: string; label: string };
const ALARM_CHANNEL = "athlyt-alarms";
const REMINDER_CHANNEL = "athlyt-reminders";
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MORNING_HOUR = 9;  // the phone's own local time
const EVENING_HOUR = 20; // follow-up asking the user to log
const DAYS_AHEAD = 14;
let queue: Promise<void> = Promise.resolve();

// One-off notifications for the next two weeks, so a finished day can be skipped.
// The app refreshes them every time it opens or a workout is logged.
function reminders(planDays: string[], hasAlarms: boolean, doneToday: boolean): LocalNotificationSchema[] {
  const out: LocalNotificationSchema[] = [];
  const now = Date.now();
  for (let d = 0; d < DAYS_AHEAD; d++) {
    const day = new Date();
    day.setDate(day.getDate() + d);
    if (!planDays.includes(WEEKDAYS[day.getDay()]) || (d === 0 && doneToday)) continue;
    const at = (hour: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, 0, 0);
    if (!hasAlarms && at(MORNING_HOUR).getTime() > now) {
      out.push({
        id: 1000 + d * 2, channelId: REMINDER_CHANNEL,
        title: "Workout day",
        body: "Today’s session is on your plan. Train, then log it in ATHLYT to keep your streak.",
        schedule: { at: at(MORNING_HOUR), allowWhileIdle: true },
      });
    }
    if (at(EVENING_HOUR).getTime() > now) {
      out.push({
        id: 1001 + d * 2, channelId: REMINDER_CHANNEL,
        title: "Did you train today?",
        body: "Log your workout in ATHLYT so today counts toward your streak.",
        schedule: { at: at(EVENING_HOUR), allowWhileIdle: true },
      });
    }
  }
  return out;
}

async function replaceAll(alarms: Alarm[], planDays: string[], doneToday: boolean) {
  const { notifications: pending } = await LocalNotifications.getPending();
  if (pending.length) await LocalNotifications.cancel({ notifications: pending });

  const upcoming = reminders(planDays, alarms.length > 0, doneToday);
  if (!alarms.length && !upcoming.length) return;

  let { display } = await LocalNotifications.checkPermissions();
  if (display !== "granted") ({ display } = await LocalNotifications.requestPermissions());
  if (display !== "granted") throw new Error("Notifications are turned off for ATHLYT.");

  if (upcoming.length) {
    await LocalNotifications.createChannel({ id: REMINDER_CHANNEL, name: "Workout reminders", importance: 4 });
    await LocalNotifications.schedule({ notifications: upcoming });
  }
  if (!alarms.length) return;

  await LocalNotifications.createChannel({
    id: ALARM_CHANNEL, name: "Workout alarms", importance: 5, vibration: true, sound: "athlyt_alarm",
  });
  const exact = await LocalNotifications.checkExactNotificationSetting();
  if (exact.exact_alarm !== "granted") await LocalNotifications.changeExactNotificationSetting();

  await LocalNotifications.schedule({
    notifications: alarms.map((alarm, index) => {
      const [hour, minute] = alarm.time.split(":").map(Number);
      return {
        id: index + 1,
        title: `ATHLYT · ${alarm.label}`,
        body: "Time to train. Log your workout in ATHLYT when you’re done.",
        channelId: ALARM_CHANNEL,
        schedule: { on: { hour, minute }, allowWhileIdle: true }, // repeats daily
      };
    }),
  });
}

// Does nothing in a normal browser. Calls run one at a time so edits can't overlap.
export function syncNativeAlarms(alarms: Alarm[], planDays: string[] = [], doneToday = false) {
  if (!Capacitor.isNativePlatform()) return Promise.resolve();
  const next = queue.then(() => replaceAll(alarms, planDays, doneToday));
  queue = next.catch(() => {});
  return next;
}
