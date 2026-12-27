import { basename, join } from 'node:path';

import { devices, type Project } from '@playwright/test';

const chromiumOnly = new Set([
  'session-transport.spec.ts',
  'api-contracts.spec.ts',
  'realtime-contract.spec.ts',
  'push-device-denied.spec.ts',
  'push-device.spec.ts',
]);

const groups: string[][] = [
  ['desktop-layout.spec.ts', 'lesson-lobby.spec.ts'],
  ['builder.spec.ts', 'new-task.spec.ts', 'language.spec.ts'],
  ['messages.spec.ts', 'realtime.spec.ts', 'lesson-form-layout.spec.ts'],
  ['schedule.spec.ts', 'navigation.spec.ts', 'my-data.spec.ts', 'session-cookie.spec.ts'],
  [
    'homework.spec.ts',
    'today.spec.ts',
    'ending.spec.ts',
    'realtime-contract.spec.ts',
    'email-settings.spec.ts',
    'push-device-denied.spec.ts',
    'push-device.spec.ts',
  ],
  [
    'students.spec.ts',
    'review.spec.ts',
    'session.spec.ts',
    'teaching-settings.spec.ts',
    'lesson-lobby-refusals.spec.ts',
  ],
  ['assignment.spec.ts', 'account-edge-cases.spec.ts', 'session-transport.spec.ts', 'meeting-room.spec.ts'],
  ['library.spec.ts', 'home.spec.ts', 'join-requests.spec.ts', 'reclaim.spec.ts', 'card-retention.spec.ts'],
  [
    'groups.spec.ts',
    'bank-basket.spec.ts',
    'builder-bank.spec.ts',
    'message-attachments.spec.ts',
    'upload-transport.spec.ts',
  ],
  ['accessibility.spec.ts', 'welcome.spec.ts', 'invitations.spec.ts', 'legal.spec.ts', 'api-contracts.spec.ts'],
  [
    'bank.spec.ts',
    'smoke.spec.ts',
    'signup.spec.ts',
    'live-updates.spec.ts',
    'external-login.spec.ts',
    'message-copy-retention.spec.ts',
  ],
  [
    'lesson.spec.ts',
    'lesson-room.spec.ts',
    'settings-navigation.spec.ts',
    'empty-states.spec.ts',
    'answer-drop-zone.spec.ts',
  ],
];

function groupFor(path: string): number {
  const assigned = groups.findIndex((group) => group.includes(path));
  if (assigned !== -1) return assigned;
  let hash = 0;
  for (const character of path) hash = (Math.imul(hash, 31) + character.charCodeAt(0)) >>> 0;
  return hash % groups.length;
}

export function browserProjects(testDir: string, files: string[]): Project[] {
  const buckets = groups.map((): string[] => []);
  for (const file of files.filter((name) => name.endsWith('.ts') && name.toLowerCase().endsWith('.spec.ts')).sort()) {
    const bucket = buckets[groupFor(file)];
    if (!bucket) throw new Error('Missing Playwright group');
    bucket.push(file);
  }
  function pattern(file: string): RegExp {
    return new RegExp('^' + join(testDir, file).replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$');
  }

  return buckets.flatMap((specs, index): Project[] => {
    if (!specs.length) return [];
    const number = String(index + 1);
    const chromium: Project = {
      name: 'chromium-' + number,
      use: { ...devices['Desktop Chrome'] },
      testMatch: specs.map(pattern),
    };
    const browser = specs.filter((file) => file.endsWith('.spec.ts') && !chromiumOnly.has(basename(file))).map(pattern);
    if (!browser.length) return [chromium];
    return [
      chromium,
      {
        name: 'firefox-' + number,
        use: { ...devices['Desktop Firefox'] },
        testMatch: browser,
        grepInvert: /@coarse-pointer|@permission-change|@permission-refusal|@headless-audio/,
      },
      {
        name: 'webkit-' + number,
        use: { ...devices['Desktop Safari'] },
        testMatch: browser,
        grepInvert: /@synthetic-media|@permission-change|@permission-refusal|@headless-audio/,
      },
    ];
  });
}
