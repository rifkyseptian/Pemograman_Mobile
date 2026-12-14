import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { ReminderSettings } from '../context/AppSettingsContext';
import { ScheduleItem, daysList } from '../types';

const MANAGED_REMINDER = 'agenda-belajar-reminder';

export async function requestNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const existing = await Notifications.getPermissionsAsync();
  if (existing.granted) return true;
  const requested = await Notifications.requestPermissionsAsync();
  return requested.granted;
}

export async function clearManagedReminders() {
  if (Platform.OS === 'web') return;
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(scheduled
    .filter((item) => item.content.data?.reminderOwner === MANAGED_REMINDER)
    .map((item) => Notifications.cancelScheduledNotificationAsync(item.identifier)));
}

function nextClassDate(item: ScheduleItem, now: Date): Date | null {
  const weekday = daysList.indexOf(item.day);
  if (weekday < 0) return null;
  const [hour, minute] = item.timeStart.split(':').map(Number);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return null;
  const daysUntil = (weekday - ((now.getDay() + 6) % 7) + 7) % 7;
  const start = new Date(now);
  start.setDate(now.getDate() + daysUntil);
  start.setHours(hour, minute, 0, 0);
  const reminder = new Date(start.getTime() - 15 * 60 * 1000);
  if (reminder.getTime() <= now.getTime()) start.setDate(start.getDate() + 7);
  return new Date(start.getTime() - 15 * 60 * 1000);
}

export async function syncLocalReminders(settings: ReminderSettings, schedules: ScheduleItem[]) {
  if (Platform.OS === 'web') return;
  const permission = await Notifications.getPermissionsAsync();
  await clearManagedReminders();
  if (!permission.granted) return;

  await Notifications.setNotificationChannelAsync('reminders', {
    name: 'Pengingat Agenda',
    importance: Notifications.AndroidImportance.DEFAULT,
    vibrationPattern: [0, 250, 250, 250],
  });

  if (settings.classReminder) {
    const now = new Date();
    const upcoming = schedules
      .map((item) => ({ item, date: nextClassDate(item, now) }))
      .filter((item): item is { item: ScheduleItem; date: Date } => Boolean(item.date));
    await Promise.all(upcoming.map(({ item, date }) => Notifications.scheduleNotificationAsync({
      content: {
        title: 'Pengingat kelas',
        body: `${item.subject} dimulai 15 menit lagi${item.room ? ` di ${item.room}` : ''}.`,
        data: { reminderOwner: MANAGED_REMINDER, screen: '/' },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: 'reminders' },
    })));
  }

  if (settings.nightReminder) {
    const [hour, minute] = settings.nightReminderTime.split(':').map(Number);
    if (Number.isInteger(hour) && Number.isInteger(minute) && hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Agenda untuk besok',
          body: 'Periksa tugas dan jadwal Anda untuk esok hari.',
          data: { reminderOwner: MANAGED_REMINDER, screen: '/' },
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, channelId: 'reminders' },
      });
    }
  }
}
