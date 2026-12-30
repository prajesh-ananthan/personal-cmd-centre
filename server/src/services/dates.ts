export function todayInTimezone(timezone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function buildWindowDays(startDate: string, count = 8): string[] {
  const startMs = Date.parse(`${startDate}T00:00:00Z`);
  return Array.from({ length: count }, (_, i) =>
    new Date(startMs + i * 86_400_000).toISOString().slice(0, 10),
  );
}

export function isoDateInTimezone(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}

export function formatTimeInTimezone(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(iso));
}

function getTimeZoneOffsetMs(date: Date, timezone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const hour = get('hour') === 24 ? 0 : get('hour');
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    hour,
    get('minute'),
    get('second'),
  );
  return asUtc - date.getTime();
}

export function localDateBoundaryToIso(
  ymd: string,
  time: 'start' | 'end',
  timezone: string,
): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const hh = time === 'start' ? 0 : 23;
  const mm = time === 'start' ? 0 : 59;
  const ss = time === 'start' ? 0 : 59;
  const approxUtc = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1, hh, mm, ss));
  const offset = getTimeZoneOffsetMs(approxUtc, timezone);
  return new Date(approxUtc.getTime() - offset).toISOString();
}
