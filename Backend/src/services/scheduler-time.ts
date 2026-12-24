/**
 * Pure, dependency-free IANA timezone & calendar recurrence helpers.
 * Uses native Intl.DateTimeFormat for accurate DST, leap-year, and month-end handling.
 */

export interface LocalParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number; // 0..23
  minute: number; // 0..59
}

export const isValidTimeZone = (tz: string): boolean => {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

export const parseLocalDateTime = (value: string): LocalParts => {
  const m = String(value || '')
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) {
    throw new Error(`Invalid localDateTime format (expected YYYY-MM-DDTHH:mm): ${value}`);
  }
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  if (month < 1 || month > 12 || hour > 23 || minute > 59) {
    throw new Error(`Out-of-range localDateTime: ${value}`);
  }
  const maxDay = daysInMonth(year, month);
  if (day < 1 || day > maxDay) {
    throw new Error(`Invalid calendar day ${day} for ${year}-${month}`);
  }
  return { year, month, day, hour, minute };
};

export const formatLocalParts = (p: LocalParts): string => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
};

export const daysInMonth = (year: number, month: number): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

const getOffsetMs = (utcDate: Date, timeZone: string): number => {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = dtf.formatToParts(utcDate);
  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') map[part.type] = Number(part.value);
  }
  const hour = map.hour === 24 ? 0 : map.hour;
  const asUtc = Date.UTC(map.year, map.month - 1, map.day, hour, map.minute, map.second);
  return asUtc - utcDate.getTime();
};

/**
 * Converts a local calendar wall-clock string (YYYY-MM-DDTHH:mm) in an IANA timezone to UTC Date.
 * Performs two offset passes to resolve DST transitions accurately.
 */
export const zonedLocalToUtc = (localDateTime: string, timeZone: string): Date => {
  if (!isValidTimeZone(timeZone)) {
    throw new Error(`Invalid IANA timezone: ${timeZone}`);
  }
  const p = parseLocalDateTime(localDateTime);
  const naiveUtcMs = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, 0);
  const firstPass = new Date(naiveUtcMs - getOffsetMs(new Date(naiveUtcMs), timeZone));
  const secondPass = new Date(naiveUtcMs - getOffsetMs(firstPass, timeZone));
  return secondPass;
};

export interface RecurrenceInput {
  frequency: 'none' | 'daily' | 'weekly' | 'weekdays' | 'monthly';
  interval?: number;
  byWeekdays?: number[];
  until?: Date | null;
}

/**
 * Computes the next localDateTime and UTC Date for a calendar-based recurrence rule.
 * Preserves wall-clock local time across DST boundaries and clamps month-end / leap-year dates.
 */
export const computeNextOccurrence = (
  currentLocal: string,
  timeZone: string,
  recurrence: RecurrenceInput,
  advanceMinutes = 0
): { localDateTime: string; scheduledAt: Date; nextRunAt: Date } | null => {
  if (!recurrence || recurrence.frequency === 'none') return null;
  const interval = Math.max(1, Math.floor(recurrence.interval || 1));
  const cur = parseLocalDateTime(currentLocal);
  let next: LocalParts;

  if (recurrence.frequency === 'daily') {
    const d = new Date(Date.UTC(cur.year, cur.month - 1, cur.day + interval));
    next = {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
      hour: cur.hour,
      minute: cur.minute,
    };
  } else if (recurrence.frequency === 'weekly') {
    const d = new Date(Date.UTC(cur.year, cur.month - 1, cur.day + 7 * interval));
    next = {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
      hour: cur.hour,
      minute: cur.minute,
    };
  } else if (recurrence.frequency === 'weekdays') {
    const allowed =
      Array.isArray(recurrence.byWeekdays) && recurrence.byWeekdays.length > 0
        ? new Set(recurrence.byWeekdays.map((w) => Number(w)))
        : new Set([1, 2, 3, 4, 5]);
    let found: Date | null = null;
    for (let step = 1; step <= 14; step++) {
      const candidate = new Date(Date.UTC(cur.year, cur.month - 1, cur.day + step));
      if (allowed.has(candidate.getUTCDay())) {
        found = candidate;
        break;
      }
    }
    if (!found) return null;
    next = {
      year: found.getUTCFullYear(),
      month: found.getUTCMonth() + 1,
      day: found.getUTCDate(),
      hour: cur.hour,
      minute: cur.minute,
    };
  } else if (recurrence.frequency === 'monthly') {
    const totalMonths = cur.month - 1 + interval;
    const nextYear = cur.year + Math.floor(totalMonths / 12);
    const nextMonth = (totalMonths % 12) + 1;
    const clampedDay = Math.min(cur.day, daysInMonth(nextYear, nextMonth));
    next = {
      year: nextYear,
      month: nextMonth,
      day: clampedDay,
      hour: cur.hour,
      minute: cur.minute,
    };
  } else {
    return null;
  }

  const localDateTime = formatLocalParts(next);
  const scheduledAt = zonedLocalToUtc(localDateTime, timeZone);
  if (recurrence.until && scheduledAt.getTime() > new Date(recurrence.until).getTime()) {
    return null;
  }
  const nextRunAt = new Date(scheduledAt.getTime() - Math.max(0, advanceMinutes) * 60000);
  return { localDateTime, scheduledAt, nextRunAt };
};
