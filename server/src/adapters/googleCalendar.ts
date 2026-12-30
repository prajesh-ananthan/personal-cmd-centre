import type { NormalizedCalendar, NormalizedEvent } from '@pcc/shared';
import type { AppConfig } from '../config.js';
import type { PkcePair } from '../auth/googleAuth.js';
import {
  formatTimeInTimezone,
  isoDateInTimezone,
  localDateBoundaryToIso,
} from '../services/dates.js';
import {
  AuthExpiredError,
  type AdapterContext,
  type CalendarProviderAdapter,
  type DateWindow,
} from './types.js';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_CALENDAR_API = 'https://www.googleapis.com/calendar/v3';
export const GOOGLE_CALENDAR_READONLY_SCOPE = 'https://www.googleapis.com/auth/calendar.readonly';

export interface GoogleTokenSet {
  accessToken: string;
  refreshToken?: string;
  expiresIn?: number;
  scope?: string;
}

export function buildCalendarConnectUrl(config: AppConfig, pkce: PkcePair): string {
  const url = new URL(GOOGLE_AUTH_URL);
  url.searchParams.set('client_id', config.GOOGLE_CLIENT_ID);
  url.searchParams.set('redirect_uri', config.googleCalendarCallbackUrl);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', GOOGLE_CALENDAR_READONLY_SCOPE);
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('state', pkce.state);
  url.searchParams.set('code_challenge', pkce.codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  return url.toString();
}

export async function exchangeCalendarCode(
  config: AppConfig,
  code: string,
  codeVerifier: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GoogleTokenSet> {
  const body = new URLSearchParams({
    client_id: config.GOOGLE_CLIENT_ID,
    client_secret: config.GOOGLE_CLIENT_SECRET,
    code,
    code_verifier: codeVerifier,
    grant_type: 'authorization_code',
    redirect_uri: config.googleCalendarCallbackUrl,
  });

  const res = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!res.ok) {
    throw new Error(`Google Calendar token exchange failed (${res.status}).`);
  }

  const json = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  };
  if (!json.access_token) {
    throw new Error('Google Calendar token response missing access_token.');
  }

  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token,
    expiresIn: json.expires_in,
    scope: json.scope,
  };
}

export async function refreshGoogleAccessToken(
  config: AppConfig,
  refreshToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GoogleTokenSet> {
  const body = new URLSearchParams({
    client_id: config.GOOGLE_CLIENT_ID,
    client_secret: config.GOOGLE_CLIENT_SECRET,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  const res = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!res.ok) {
    const errText = await res.text();
    if (res.status === 400 && errText.includes('invalid_grant')) {
      throw new AuthExpiredError('Google Calendar authorization expired. Please reconnect.');
    }
    throw new Error(`Google Calendar token refresh failed (${res.status}).`);
  }

  const json = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    scope?: string;
  };
  if (!json.access_token) {
    throw new AuthExpiredError('Google Calendar token refresh returned no access token.');
  }

  return {
    accessToken: json.access_token,
    expiresIn: json.expires_in,
    scope: json.scope,
  };
}

interface RawCalendarListEntry {
  id: string;
  summary?: string;
  summaryOverride?: string;
  primary?: boolean;
  selected?: boolean;
  backgroundColor?: string;
}

interface RawCalendarEvent {
  id: string;
  status?: string;
  summary?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
}

export class GoogleCalendarAdapter implements CalendarProviderAdapter {
  readonly providerId = 'google_calendar' as const;
  readonly capabilities = { canRead: true as const, canWrite: false };

  async listCalendars(
    ctx: AdapterContext,
    selectedCalendarIds: string[] | null,
  ): Promise<NormalizedCalendar[]> {
    const fetchImpl = ctx.fetchImpl ?? fetch;
    const res = await fetchImpl(`${GOOGLE_CALENDAR_API}/users/me/calendarList`, {
      headers: { authorization: `Bearer ${ctx.accessToken}` },
    });

    if (res.status === 401 || res.status === 403) {
      throw new AuthExpiredError('Google Calendar access expired. Please reconnect.');
    }
    if (!res.ok) {
      throw new Error(`Google Calendar list failed (${res.status}).`);
    }

    const json = (await res.json()) as { items?: RawCalendarListEntry[] };
    const overrideSet = selectedCalendarIds ? new Set(selectedCalendarIds) : null;

    return (json.items ?? []).map((cal) => {
      const googleSelected = Boolean(cal.selected);
      const included = overrideSet ? overrideSet.has(cal.id) : googleSelected;
      return {
        id: cal.id,
        summary: cal.summaryOverride || cal.summary || 'Untitled calendar',
        primary: Boolean(cal.primary),
        googleSelected,
        included,
        backgroundColor: cal.backgroundColor,
      };
    });
  }

  async fetchEvents(
    ctx: AdapterContext,
    window: DateWindow,
    calendars: NormalizedCalendar[],
  ): Promise<NormalizedEvent[]> {
    const fetchImpl = ctx.fetchImpl ?? fetch;
    const active = calendars.filter((c) => c.included);
    if (active.length === 0) return [];

    const timeMin = localDateBoundaryToIso(window.today, 'start', ctx.timezone);
    const timeMax = localDateBoundaryToIso(window.endDate, 'end', ctx.timezone);

    const results = await Promise.all(
      active.map(async (cal) => {
        const url = new URL(
          `${GOOGLE_CALENDAR_API}/calendars/${encodeURIComponent(cal.id)}/events`,
        );
        url.searchParams.set('timeMin', timeMin);
        url.searchParams.set('timeMax', timeMax);
        url.searchParams.set('singleEvents', 'true');
        url.searchParams.set('orderBy', 'startTime');
        url.searchParams.set('showDeleted', 'false');
        url.searchParams.set('maxResults', '250');

        const res = await fetchImpl(url.toString(), {
          headers: { authorization: `Bearer ${ctx.accessToken}` },
        });

        if (res.status === 401 || res.status === 403) {
          throw new AuthExpiredError('Google Calendar access expired. Please reconnect.');
        }
        if (!res.ok) {
          throw new Error(`Google Calendar events fetch failed (${res.status}).`);
        }

        const json = (await res.json()) as { items?: RawCalendarEvent[] };
        const normalized: NormalizedEvent[] = [];

        for (const ev of json.items ?? []) {
          if (ev.status === 'cancelled') continue;
          const title = ev.summary?.trim() || '(No title)';

          if (ev.start?.date) {
            normalized.push({
              id: `gcal:${cal.id}:${ev.id}`,
              provider: 'google_calendar',
              title,
              calendarId: cal.id,
              calendarName: cal.summary,
              allDay: true,
              date: ev.start.date,
              exclusiveEnd: ev.end?.date ?? ev.start.date,
              startIso: ev.start.date,
            });
          } else if (ev.start?.dateTime) {
            normalized.push({
              id: `gcal:${cal.id}:${ev.id}`,
              provider: 'google_calendar',
              title,
              calendarId: cal.id,
              calendarName: cal.summary,
              allDay: false,
              date: isoDateInTimezone(ev.start.dateTime, ctx.timezone),
              startTime: formatTimeInTimezone(ev.start.dateTime, ctx.timezone),
              endTime: ev.end?.dateTime
                ? formatTimeInTimezone(ev.end.dateTime, ctx.timezone)
                : undefined,
              startIso: ev.start.dateTime,
            });
          }
        }

        return normalized;
      }),
    );

    return results.flat().sort((a, b) => {
      if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
      return a.startIso.localeCompare(b.startIso);
    });
  }
}
