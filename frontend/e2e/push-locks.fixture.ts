import { type PushOwnership, runExclusive, takeOwnership } from '../src/lib/push/pushLocks.ts';

const status = document.querySelector('#status');
if (status === null) throw new Error('the native lock fixture has no status field');
let ownership: PushOwnership | undefined;

document.querySelector('#acquire')?.addEventListener('click', () => {
  void runExclusive(async () => {
    ownership = await takeOwnership();
    status.textContent = 'Acquired';
  }).catch(() => {
    status.textContent = 'Ownership could not be acquired';
  });
});
document.querySelector('#inspect')?.addEventListener('click', () => {
  void runExclusive(async () => {
    status.textContent = (await ownership?.isHeld()) === true ? 'Held' : 'Lost';
  }).catch(() => {
    status.textContent = 'Ownership could not be checked';
  });
});
document.querySelector('#release')?.addEventListener('click', () => {
  ownership?.release();
  status.textContent = 'Released';
});
