export function formatDateParts(
  isoDate: string,
  options: Intl.DateTimeFormatOptions,
  locale = 'en-MY',
): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    ...options,
  }).format(new Date(`${isoDate}T12:00:00Z`));
}

export function formatLongDate(isoDate: string): string {
  return formatDateParts(isoDate, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function formatTimestamp(iso: string | null, timezone: string): string {
  if (!iso) return 'Never';
  try {
    return new Intl.DateTimeFormat('en-MY', {
      timeZone: timezone,
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function getGreetingForTimezone(timezone: string, now = new Date()): string {
  try {
    const hourStr = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hour: 'numeric',
      hour12: false,
    }).format(now);
    const hour = Number.parseInt(hourStr, 10) % 24;
    if (hour < 12) return 'Good morning.';
    if (hour < 18) return 'Good afternoon.';
    return 'Good evening.';
  } catch {
    return 'Hello.';
  }
}

export function getTimezoneLabel(timezone: string): string {
  const match = COMMON_TIMEZONES.find((tz) => tz.value === timezone);
  return match ? match.label : timezone;
}

export function buildWindowDays(startDate: string, count = 8): string[] {
  const startMs = Date.parse(`${startDate}T00:00:00Z`);
  return Array.from({ length: count }, (_, i) =>
    new Date(startMs + i * 86_400_000).toISOString().slice(0, 10),
  );
}

export const COMMON_TIMEZONES = [
  { value: 'Asia/Kuala_Lumpur', label: 'Kuala Lumpur (GMT+8)' },
  { value: 'Asia/Singapore', label: 'Singapore (GMT+8)' },
  { value: 'Asia/Tokyo', label: 'Tokyo (GMT+9)' },
  { value: 'Australia/Sydney', label: 'Sydney (AET)' },
  { value: 'Europe/London', label: 'London (GMT/BST)' },
  { value: 'America/New_York', label: 'New York (ET)' },
  { value: 'America/Los_Angeles', label: 'Los Angeles (PT)' },
  { value: 'UTC', label: 'UTC' },
];
