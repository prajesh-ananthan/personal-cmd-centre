import type { ProviderId } from '@pcc/shared';
import {
  defaultPriorities,
  defaultSettings,
  type AppRepository,
  type IntegrationDoc,
  type PrioritiesDoc,
  type SourceCacheDoc,
  type UserSettingsDoc,
} from './types.js';

export class MemoryRepository implements AppRepository {
  private readonly settings = new Map<string, UserSettingsDoc>();
  private readonly priorities = new Map<string, PrioritiesDoc>();
  private readonly integrations = new Map<string, IntegrationDoc>();
  private readonly caches = new Map<string, SourceCacheDoc>();

  async getSettings(userId: string, email: string): Promise<UserSettingsDoc> {
    return this.settings.get(userId) ?? defaultSettings(email);
  }

  async saveSettings(userId: string, settings: UserSettingsDoc): Promise<void> {
    this.settings.set(userId, settings);
  }

  async getPriorities(userId: string): Promise<PrioritiesDoc> {
    return this.priorities.get(userId) ?? defaultPriorities();
  }

  async savePriorities(userId: string, doc: PrioritiesDoc): Promise<void> {
    this.priorities.set(userId, doc);
  }

  async getIntegration(userId: string, provider: ProviderId): Promise<IntegrationDoc | null> {
    return this.integrations.get(`${userId}:${provider}`) ?? null;
  }

  async saveIntegration(userId: string, doc: IntegrationDoc): Promise<void> {
    this.integrations.set(`${userId}:${doc.provider}`, doc);
  }

  async getCache<T>(userId: string, provider: ProviderId): Promise<SourceCacheDoc<T> | null> {
    return (this.caches.get(`${userId}:${provider}`) as SourceCacheDoc<T> | undefined) ?? null;
  }

  async saveCache<T>(userId: string, doc: SourceCacheDoc<T>): Promise<void> {
    this.caches.set(`${userId}:${doc.provider}`, doc);
  }
}
