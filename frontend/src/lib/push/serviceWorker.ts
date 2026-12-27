import { parsePushMessage, pushClickPath, pushLanguage, pushNotification } from './workerMessages.ts';

interface ExtendableEvent {
  waitUntil(work: Promise<unknown>): void;
}

interface PushEvent extends ExtendableEvent {
  readonly data: { text(): string } | null;
}

interface NotificationClickEvent extends ExtendableEvent {
  readonly notification: { readonly data: unknown; close(): void };
}

interface PushWindow {
  readonly url: string;
  focus(): Promise<unknown>;
}

interface PushWorkerScope {
  readonly location: { readonly href: string; readonly origin: string };
  readonly navigator: { readonly language: string };
  skipWaiting(): Promise<void>;
  readonly registration: { showNotification(title: string, options: NotificationOptions): Promise<void> };
  readonly clients: {
    matchAll(options: { type: 'window'; includeUncontrolled: true }): Promise<readonly PushWindow[]>;
    openWindow(url: string): Promise<unknown>;
  };
  addEventListener(type: 'push', listener: (event: PushEvent) => void): void;
  addEventListener(type: 'notificationclick', listener: (event: NotificationClickEvent) => void): void;
}

const worker = self as unknown as PushWorkerScope;
void worker.skipWaiting();
const language = pushLanguage(worker.location.href, worker.navigator.language);

async function openNotification(data: unknown): Promise<void> {
  const destination = new URL(pushClickPath(data), worker.location.origin).href;
  const openWindows = await worker.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const existingWindow = openWindows.find((window) => window.url === destination);
  if (existingWindow !== undefined) {
    await existingWindow.focus();
    return;
  }
  await worker.clients.openWindow(destination);
}

worker.addEventListener('push', (event): void => {
  const { title, options } = pushNotification(parsePushMessage(event.data?.text()), language);
  event.waitUntil(worker.registration.showNotification(title, options));
});

worker.addEventListener('notificationclick', (event): void => {
  event.notification.close();
  event.waitUntil(openNotification(event.notification.data));
});
