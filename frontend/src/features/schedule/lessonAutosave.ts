import { useState, useSyncExternalStore } from 'react';

import { useScheduler } from '../../app/clock.ts';
import { type Scheduler, type Session, useSession } from '../../lib/api/session.ts';
import { type Autosave, type AutosaveStatus, autosaveDelay } from '../shared/notesAutosave.ts';

const pending = new WeakMap<Session, Map<string, LessonDraft>>();

interface DraftOptions {
  readonly id: string;
  readonly session: Session;
  readonly epoch: number;
  readonly scheduler: Scheduler;
  readonly save: (text: string) => Promise<boolean>;
}

class LessonDraft {
  readonly options: DraftOptions;
  private readonly listeners = new Set<() => void>();
  private status: AutosaveStatus = 'idle';
  private text = '';
  private cancel: (() => void) | undefined;
  private unsubscribe: (() => void) | undefined;
  private discarded = false;
  private sending = false;
  private dirty = false;
  private queued = false;

  constructor(options: DraftOptions) {
    this.options = options;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly snapshot = (): AutosaveStatus => this.status;

  initial(stored: string): string {
    return this.dirty || this.sending ? this.text : stored;
  }

  private publish(status: AutosaveStatus): void {
    this.status = status;
    for (const listener of this.listeners) listener();
  }

  private active(): boolean {
    const { session, epoch } = this.options;
    return !this.discarded && session.currentEpoch() === epoch && session.snapshot().kind === 'signedIn';
  }

  discard(): void {
    this.discarded = true;
    this.clear();
  }

  private clear(): void {
    this.cancel?.();
    this.cancel = undefined;
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    const { session, id } = this.options;
    const entries = pending.get(session);
    if (entries?.get(id) === this) entries.delete(id);
    this.dirty = false;
    this.queued = false;
    this.text = '';
  }

  readonly changed = (text: string): void => {
    if (!this.active()) return;
    const { session, id, scheduler } = this.options;
    if (this.unsubscribe === undefined) {
      const entries = pending.get(session) ?? new Map<string, LessonDraft>();
      pending.set(session, entries);
      entries.set(id, this);
      this.unsubscribe = session.subscribe(() => {
        if (!this.active()) this.clear();
      });
    }
    this.text = text;
    this.dirty = true;
    this.cancel?.();
    this.cancel = scheduler.schedule(autosaveDelay, this.flush);
    if (!this.sending) this.publish('editing');
  };

  readonly left = (): void => {
    if (this.status !== 'failed') this.flush();
  };

  readonly flush = (): void => {
    this.cancel?.();
    this.cancel = undefined;
    if (!this.dirty || !this.active()) return;
    if (this.sending) {
      this.queued = true;
      return;
    }
    this.dirty = false;
    this.queued = false;
    this.sending = true;
    this.publish('saving');
    this.options.save(this.text).then(this.finish, () => {
      this.finish(false);
    });
  };

  private readonly finish = (saved: boolean): void => {
    this.sending = false;
    if (!this.active()) {
      this.clear();
      return;
    }
    if (this.queued) {
      this.flush();
    } else if (this.dirty) {
      this.publish('editing');
    } else if (!saved) {
      this.dirty = true;
      this.publish('failed');
    } else {
      this.clear();
      this.publish('saved');
    }
  };
}

export function discardLessonDraft(session: Session, id: string): void {
  pending.get(session)?.get(id)?.discard();
}

export function useLessonAutosave(
  id: string,
  stored: string,
  save: (text: string) => Promise<boolean>,
): Autosave & { readonly initial: string } {
  const scheduler = useScheduler();
  const session = useSession();
  const [draft] = useState(() => {
    const epoch = session.currentEpoch();
    const existing = pending.get(session)?.get(id);
    return existing?.options.epoch === epoch ? existing : new LessonDraft({ session, id, epoch, scheduler, save });
  });
  const [initial] = useState(() => draft.initial(stored));
  const status = useSyncExternalStore(draft.subscribe, draft.snapshot);
  return {
    initial,
    status,
    unsaved: status === 'editing' || status === 'saving' || status === 'failed',
    changed: draft.changed,
    left: draft.left,
    retry: draft.flush,
  };
}
