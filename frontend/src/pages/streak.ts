function dayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/** Consecutive calendar days (ending today or yesterday) with at least one saved item. */
export function computeStreak(items: { created_at: string }[]): number {
  const days = new Set(items.map((i) => dayKey(new Date(i.created_at))));
  const oneDayMs = 24 * 60 * 60 * 1000;
  const cursor = new Date();
  cursor.setHours(0, 0, 0, 0);

  // Streak isn't broken until a full day passes with no save, so an empty
  // "today" still counts from yesterday.
  if (!days.has(dayKey(cursor))) {
    cursor.setTime(cursor.getTime() - oneDayMs);
  }

  let streak = 0;
  while (days.has(dayKey(cursor))) {
    streak++;
    cursor.setTime(cursor.getTime() - oneDayMs);
  }
  return streak;
}

export interface StreakDay {
  letter: string;
  saved: boolean;
  isToday: boolean;
}

/** The last 7 calendar days, oldest first, ending today. */
export function lastSevenDays(items: { created_at: string }[]): StreakDay[] {
  const days = new Set(items.map((i) => dayKey(new Date(i.created_at))));
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date();
    day.setDate(day.getDate() - (6 - i));
    return {
      letter: "SMTWTFS"[day.getDay()],
      saved: days.has(dayKey(day)),
      isToday: i === 6,
    };
  });
}

const seenKey = (userId: string) => `pepper_streak_seen:${userId}`;

export function streakSeenToday(userId: string): boolean {
  return localStorage.getItem(seenKey(userId)) === dayKey(new Date());
}

export function markStreakSeen(userId: string): void {
  localStorage.setItem(seenKey(userId), dayKey(new Date()));
}
