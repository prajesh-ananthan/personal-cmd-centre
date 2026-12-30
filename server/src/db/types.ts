import type {
  AutoClearedNotice,
  PinnedPriority,
  ProviderId,
  SourceStatus,
  UserSettingsResponse,
} from '@pcc/shared';

export type UserSettingsDoc = UserSettingsResponse;

export interface PrioritiesDoc {
  items: PinnedPriority[];
  lastAutoCleared?: AutoClearedNotice[];
  updatedAt: string;
}

export interface IntegrationDoc {
  provider: ProviderId;
  connected: boolean;
  scopes: string[];
  encryptedAccessToken: string;
  encryptedRefreshToken?: string;
  tokenExpiresAt?: string;
  status: SourceStatus;
  lastSuccessAt?: string;
  lastAttemptAt?: string;
  lastError?: string;
}

export interface SourceCacheDoc<T = unknown> {
  provider: ProviderId;
  fetchedAt: string;
  timezone: string;
  meta: {
    itemCount: number;
    calendarsChecked?: number;
    windowStart?: string;
    windowEnd?: string;
  };
  data: T;
}

export interface AppRepository {
  getSettings(userId: string, email: string): Promise<UserSettingsDoc>;
  saveSettings(userId: string, settings: UserSettingsDoc): Promise<void>;

  getPriorities(userId: string): Promise<PrioritiesDoc>;
  savePriorities(userId: string, doc: PrioritiesDoc): Promise<void>;

  getIntegration(userId: string, provider: ProviderId): Promise<IntegrationDoc | null>;
  saveIntegration(userId: string, doc: IntegrationDoc): Promise<void>;

  getCache<T>(userId: string, provider: ProviderId): Promise<SourceCacheDoc<T> | null>;
  saveCache<T>(userId: string, doc: SourceCacheDoc<T>): Promise<void>;
}

export const DEFAULT_TIMEZONE = 'Asia/Kuala_Lumpur';

export function defaultSettings(email: string): UserSettingsDoc {
  return {
    email,
    timezone: DEFAULT_TIMEZONE,
    selectedCalendarIds: null,
    updatedAt: new Date().toISOString(),
  };
}

export function defaultPriorities(): PrioritiesDoc {
  return {
    items: [],
    updatedAt: new Date().toISOString(),
  };
}
