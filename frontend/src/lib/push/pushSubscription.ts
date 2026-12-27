import type { ApiClient } from '../api/client.ts';
import {
  type OwnedBinding,
  observedPushBinding,
  pushBindingDigests,
  releaseObservedPushBinding,
  releasePushSessionOwnership,
  samePushBinding,
  verifiedPushBinding,
} from './pushBinding.ts';
import type { DeviceSubscription, PushDevice } from './pushDevice.ts';
import type { PushLanguage } from './workerMessages.ts';

export type PushActionState =
  | 'on'
  | 'off'
  | 'denied'
  | 'readFailed'
  | 'saveFailed'
  | 'saveUnknown'
  | 'disableFailed'
  | 'cleanupFailed'
  | 'departed';
type PutResult = 'saved' | 'rejected' | 'indeterminate';
let unconfirmedCreation: OwnedBinding | undefined;

interface PendingRegistration {
  readonly binding: DeviceSubscription;
  readonly indeterminate: boolean;
  readonly created: boolean;
}

export interface PushSubscriptionAPI {
  readonly read: (binding: DeviceSubscription | undefined, current: () => boolean) => Promise<boolean>;
  readonly keyMatches: (publicKey: string) => Promise<boolean>;
  readonly put: (binding: DeviceSubscription) => Promise<PutResult>;
  readonly remove: () => Promise<void>;
}

export interface PushSubscriptionOptions {
  readonly api: PushSubscriptionAPI;
  readonly device: PushDevice;
  readonly current: () => boolean;
  readonly publicKey: string;
  readonly sessionId: string;
  readonly language: () => PushLanguage;
}

export function pushSubscriptionAPI(client: ApiClient): PushSubscriptionAPI {
  const path = '/api/v1/push/subscription';
  return {
    read: async (binding, current): Promise<boolean> => {
      const digests = binding === undefined ? undefined : await pushBindingDigests(binding);
      if (!current()) return false;
      const result = await client.GET(path, {
        params:
          digests === undefined
            ? {}
            : {
                header: {
                  'X-OVC-Push-Endpoint-Digest': digests.endpoint,
                  'X-OVC-Push-Binding-Digest': digests.binding,
                },
              },
      });
      if (!result.response.ok || result.data === undefined) throw new Error('could not read push state');
      return result.data.subscribed;
    },
    keyMatches: async (publicKey): Promise<boolean> => {
      const result = await client.GET('/api/v1/users/me', { cache: 'no-store' });
      return result.data?.web_push?.public_key === publicKey;
    },
    put: async (binding): Promise<PutResult> => {
      try {
        const { response } = await client.PUT(path, { body: binding });
        if (response.status === 204) return 'saved';
        return response.status >= 400 && response.status < 500 && response.status !== 408
          ? 'rejected'
          : 'indeterminate';
      } catch {
        return 'indeterminate';
      }
    },
    remove: async (): Promise<void> => {
      const { response } = await client.DELETE(path);
      if (response.status !== 204) throw new Error('could not delete push state');
    },
  };
}

export class PushSubscriptionControl {
  private pending: PendingRegistration | undefined;

  private cleanupOwner: OwnedBinding | undefined;

  private readonly options: PushSubscriptionOptions;

  constructor(options: PushSubscriptionOptions) {
    this.options = options;
  }

  readonly read = (): Promise<PushActionState> => {
    const { api, device, current, sessionId } = this.options;
    return device.runExclusive(async () => {
      if (!current()) return 'departed';
      const local = await device.readSubscription();
      if (!current()) return 'departed';
      const subscribed = await api.read(local, current);
      if (!current()) return 'departed';
      if (local === undefined) {
        releasePushSessionOwnership(sessionId);
        if (subscribed) await api.remove();
        return current() ? 'off' : 'departed';
      }
      if (subscribed) {
        return (await this.confirmBinding(local)) === undefined ? 'departed' : 'on';
      }
      const remembered = await this.ownedBinding(local);
      if (!current()) return 'departed';
      if (remembered !== undefined && remembered === unconfirmedCreation) return 'saveUnknown';
      releasePushSessionOwnership(sessionId);
      const sessionSubscribed = await api.read(undefined, current);
      return !current() ? 'departed' : sessionSubscribed ? 'on' : 'off';
    });
  };

  readonly enable = async (): Promise<PushActionState> => {
    const { api, device, current, publicKey, language, sessionId } = this.options;
    if (!current()) return 'departed';
    try {
      if (this.pending === undefined && (await device.requestPermission()) !== 'granted') {
        return current() ? 'denied' : 'departed';
      }
      return await device.runExclusive(async () => {
        if (!current()) return 'departed';
        if (this.pending === undefined) {
          const prior = await device.readSubscription();
          if (!current()) return 'departed';
          if (prior !== undefined) {
            const matches = await api.read(prior, current);
            if (!current()) return 'departed';
            if (matches) {
              return (await this.confirmBinding(prior)) === undefined ? 'departed' : 'on';
            }
          }
          let binding: DeviceSubscription;
          try {
            binding = await device.subscribe(publicKey, language(), current, () => api.keyMatches(publicKey));
          } catch {
            if (!current()) return 'departed';
            await device.clear(undefined, current);
            return current() ? 'saveFailed' : 'departed';
          }
          const created = !samePushBinding(prior, binding);
          if (created) unconfirmedCreation = await verifiedPushBinding(device, sessionId, binding, current);
          if (!current() || (created && unconfirmedCreation === undefined)) {
            if (created) await device.clear(binding, () => true);
            return 'departed';
          }
          this.pending = { binding, indeterminate: false, created };
        } else {
          const binding = await device.readSubscription();
          if (!current()) return 'departed';
          if (!samePushBinding(binding, this.pending.binding)) {
            this.pending = undefined;
            return 'saveFailed';
          }
        }
        return this.save(this.pending);
      });
    } catch {
      return current() ? 'saveFailed' : 'departed';
    }
  };

  readonly disable = (): Promise<PushActionState> => {
    const { api, device, current } = this.options;
    return device.runExclusive(async () => {
      if (!current()) return 'departed';
      try {
        const local = await device.readSubscription();
        if (!current()) return 'departed';
        const remembered = await this.ownedBinding(local);
        if (remembered !== this.cleanupOwner && remembered !== unconfirmedCreation) this.cleanupOwner = undefined;
        else this.cleanupOwner = remembered;
        const confirmed = local !== undefined && (await api.read(local, current).catch(() => false));
        if (!current()) return 'departed';
        if (confirmed) this.cleanupOwner = await this.confirmBinding(local);
      } catch {
        this.cleanupOwner = undefined;
      }
      if (!current()) return 'departed';
      try {
        await api.remove();
      } catch {
        return current() ? 'disableFailed' : 'departed';
      }
      this.pending = undefined;
      return this.cleanup();
    });
  };

  readonly retryCleanup = (): Promise<PushActionState> => this.options.device.runExclusive(() => this.cleanup());

  private async confirmBinding(binding: DeviceSubscription): Promise<OwnedBinding | undefined> {
    const { device, current, sessionId } = this.options;
    const owner = await verifiedPushBinding(device, sessionId, binding, current);
    if (owner !== undefined && owner === unconfirmedCreation) unconfirmedCreation = undefined;
    return owner;
  }

  private async ownedBinding(binding: DeviceSubscription | undefined): Promise<OwnedBinding | undefined> {
    const owner = observedPushBinding();
    return owner?.sessionId === this.options.sessionId &&
      samePushBinding(owner.binding, binding) &&
      (await owner.lease.isHeld())
      ? owner
      : undefined;
  }

  private async cleanup(): Promise<PushActionState> {
    const { device, current } = this.options;
    if (!current()) return 'departed';
    try {
      const owner = this.cleanupOwner;
      if (owner === undefined) {
        await device.clear(undefined, current);
      } else if (await owner.lease.isHeld()) {
        await device.clear(owner.binding, current);
        if (!current()) return 'departed';
        releaseObservedPushBinding(owner);
        if (owner === unconfirmedCreation) unconfirmedCreation = undefined;
      }
      this.cleanupOwner = undefined;
      return 'off';
    } catch {
      return current() ? 'cleanupFailed' : 'departed';
    }
  }

  private async save(pending: PendingRegistration): Promise<PushActionState> {
    const { api, device, current } = this.options;
    let result = await api.put(pending.binding);
    const indeterminate = pending.indeterminate || result === 'indeterminate';
    if (current() && result === 'indeterminate') {
      result = await api.put(pending.binding);
    }
    if (!current()) {
      if (pending.created) await device.clear(pending.binding, () => true);
      return 'departed';
    }
    this.pending = { ...pending, indeterminate };
    try {
      if (result === 'saved' || (await api.read(pending.binding, current))) {
        this.pending = undefined;
        return (await this.confirmBinding(pending.binding)) === undefined ? 'departed' : 'on';
      }
      if (!current()) return 'departed';
      const sessionSubscribed = await api.read(undefined, current);
      if (!current()) return 'departed';
      if (sessionSubscribed) return 'on';
      if (indeterminate) return 'saveUnknown';
      this.pending = undefined;
      if (pending.created) {
        const owner = await this.ownedBinding(pending.binding);
        if (owner !== undefined && current()) {
          await device.clear(pending.binding, current);
          releaseObservedPushBinding(owner);
          if (owner === unconfirmedCreation) unconfirmedCreation = undefined;
        }
      }
      return 'saveFailed';
    } catch {
      return current() ? 'saveUnknown' : 'departed';
    }
  }
}
