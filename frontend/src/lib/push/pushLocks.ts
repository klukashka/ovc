export interface PushOwnership {
  readonly isHeld: () => Promise<boolean>;
  readonly release: () => void;
}

const pushDeviceLock = 'ovc-push-device';
const pushOwnerLock = 'ovc-push-owner';
let queued: Promise<unknown> = Promise.resolve();

export function runExclusive<Result>(action: () => Promise<Result>): Promise<Result> {
  if ('locks' in navigator) return navigator.locks.request(pushDeviceLock, action);
  const current = queued.then(action);
  queued = current.then(
    () => undefined,
    () => undefined,
  );
  return current;
}

export async function takeOwnership(): Promise<PushOwnership> {
  let endHold = (): void => undefined;
  const hold = new Promise<void>((resolve) => {
    endHold = resolve;
  });
  const owner = async (): Promise<string | undefined> =>
    (await navigator.locks.query()).held?.find((lock) => lock.name === pushOwnerLock)?.clientId;
  const clientId = await new Promise<string>((resolve, reject) => {
    void navigator.locks
      .request(pushOwnerLock, { steal: true }, async () => {
        const id = await owner();
        if (id === undefined) throw new Error('could not identify the device owner');
        resolve(id);
        await hold;
      })
      .catch(reject);
  });
  let released = false;
  return {
    isHeld: async (): Promise<boolean> => !released && (await owner()) === clientId,
    release: (): void => {
      released = true;
      endHold();
    },
  };
}
