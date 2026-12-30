import { Firestore } from '@google-cloud/firestore';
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

export class FirestoreRepository implements AppRepository {
  private readonly db: Firestore;

  constructor(projectId?: string) {
    this.db = new Firestore({
      ...(projectId ? { projectId } : {}),
      ignoreUndefinedProperties: true,
    });
  }

  private userDoc(userId: string) {
    return this.db.collection('users').doc(userId);
  }

  async getSettings(userId: string, email: string): Promise<UserSettingsDoc> {
    const snap = await this.userDoc(userId).collection('meta').doc('settings').get();
    if (!snap.exists) return defaultSettings(email);
    return snap.data() as UserSettingsDoc;
  }

  async saveSettings(userId: string, settings: UserSettingsDoc): Promise<void> {
    await this.userDoc(userId).collection('meta').doc('settings').set(settings, { merge: false });
  }

  async getPriorities(userId: string): Promise<PrioritiesDoc> {
    const snap = await this.userDoc(userId).collection('meta').doc('priorities').get();
    if (!snap.exists) return defaultPriorities();
    return snap.data() as PrioritiesDoc;
  }

  async savePriorities(userId: string, doc: PrioritiesDoc): Promise<void> {
    await this.userDoc(userId).collection('meta').doc('priorities').set(doc, { merge: false });
  }

  async getIntegration(userId: string, provider: ProviderId): Promise<IntegrationDoc | null> {
    const snap = await this.userDoc(userId).collection('integrations').doc(provider).get();
    if (!snap.exists) return null;
    return snap.data() as IntegrationDoc;
  }

  async saveIntegration(userId: string, doc: IntegrationDoc): Promise<void> {
    await this.userDoc(userId)
      .collection('integrations')
      .doc(doc.provider)
      .set(doc, { merge: false });
  }

  async getCache<T>(userId: string, provider: ProviderId): Promise<SourceCacheDoc<T> | null> {
    const snap = await this.userDoc(userId).collection('cache').doc(provider).get();
    if (!snap.exists) return null;
    return snap.data() as SourceCacheDoc<T>;
  }

  async saveCache<T>(userId: string, doc: SourceCacheDoc<T>): Promise<void> {
    await this.userDoc(userId).collection('cache').doc(doc.provider).set(doc, { merge: false });
  }
}
