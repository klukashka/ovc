import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { type ReactElement, useState } from 'react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, onTestFinished, test } from 'vitest';

import { SchedulerContext } from '../../app/clock.ts';
import { type MediaQueries, MediaQueriesContext, fixedMediaQueries } from '../../app/context.ts';
import { type ManualScheduler, manualScheduler } from '../../lib/api/fakeTransport.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import { Emblem, EmblemRandomContext, type RandomSource, emblemTiming, reducedMotionQuery } from './Emblem.tsx';

interface Rendered {
  readonly scheduler: ManualScheduler;
  readonly showUnread: (unread: number | null) => void;
}

const lowestDraw: RandomSource = () => 0;
const motionAllowed = fixedMediaQueries([]);
const motionReduced = fixedMediaQueries([reducedMotionQuery]);

function SaveWithAlert(): ReactElement {
  const [failed, setFailed] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setFailed(true);
        }}
      >
        Save
      </button>
      {failed ? <p role="alert">The change was not saved.</p> : null}
    </>
  );
}

async function renderEmblem(
  unread: number | null = null,
  mediaQueries: MediaQueries = motionAllowed,
  random: RandomSource = lowestDraw,
): Promise<Rendered> {
  const i18n = await createI18n('en');
  const scheduler = manualScheduler();
  const tree = (shown: number | null): ReactElement => (
    <I18nextProvider i18n={i18n}>
      <SchedulerContext value={scheduler}>
        <MediaQueriesContext value={mediaQueries}>
          <EmblemRandomContext value={random}>
            <Emblem unread={shown} />
            <SaveWithAlert />
          </EmblemRandomContext>
        </MediaQueriesContext>
      </SchedulerContext>
    </I18nextProvider>
  );
  const { rerender } = render(tree(unread));
  return {
    scheduler,
    showUnread: (next): void => {
      rerender(tree(next));
    },
  };
}

function appendedAlert(text: string | null): HTMLElement {
  const alert = document.createElement('p');
  alert.setAttribute('role', 'alert');
  if (text !== null) {
    alert.append(document.createTextNode(text));
  }
  onTestFinished(() => {
    alert.remove();
  });
  return alert;
}

async function appendToPage(element: HTMLElement): Promise<void> {
  await act(async () => {
    document.body.append(element);
    await Promise.resolve();
  });
}

function emblem(): Element {
  return screen.getByRole('img', { name: 'OVC' });
}

function pose(): string | null {
  return emblem().getAttribute('data-emblem-pose');
}

afterEach(() => {
  cleanup();
});

describe('the OVC emblem', (): void => {
  test('is one image named OVC whose letters and pupils are hidden from assistive technology', async (): Promise<void> => {
    await renderEmblem();

    const image = screen.getByRole('img', { name: 'OVC' });

    expect(image.textContent).toBe('OVC');
    expect(image.querySelectorAll('[data-emblem-pupil]')).toHaveLength(2);
    expect(image.querySelector('g')?.getAttribute('aria-hidden')).toBe('true');
    expect(image.closest('[tabindex]')).toBeNull();
  });

  test('rests with its pupils looking toward the V', async (): Promise<void> => {
    await renderEmblem();

    const pupils = [...emblem().querySelectorAll<SVGCircleElement>('[data-emblem-pupil]')];

    expect(pose()).toBe('rest');
    expect(pupils.map((pupil) => pupil.style.transform)).toEqual([
      expect.stringMatching(/^translateX\(52\.8\d*px\)$/),
      expect.stringMatching(/^translateX\(-54\.9\d*px\)$/),
    ]);
  });

  test('blinks once the drawn gap of 4 to 8 seconds has passed', async (): Promise<void> => {
    const { scheduler } = await renderEmblem();

    act(() => {
      scheduler.pass(emblemTiming.shortestBlinkGap);
    });

    expect(pose()).toBe('blink');
  });

  test('opens its eyes again after the blink', async (): Promise<void> => {
    const { scheduler } = await renderEmblem();
    act(() => {
      scheduler.pass(emblemTiming.shortestBlinkGap);
    });

    act(() => {
      scheduler.pass(emblemTiming.blink);
    });

    expect(pose()).toBe('rest');
  });

  test('waits the longest gap when the random source draws its highest value', async (): Promise<void> => {
    const { scheduler } = await renderEmblem(null, motionAllowed, () => 1);

    act(() => {
      scheduler.pass(emblemTiming.shortestBlinkGap + emblemTiming.blinkGapSpread - 1);
    });

    expect(pose()).toBe('rest');
  });

  test('stays at rest and schedules nothing under reduced motion', async (): Promise<void> => {
    const { scheduler } = await renderEmblem(2, motionReduced);

    act(() => {
      scheduler.pass(60_000);
    });

    expect(pose()).toBe('rest');
    expect(scheduler.pendingDelays()).toEqual([]);
  });

  test('is not startled by the pointer under reduced motion', async (): Promise<void> => {
    await renderEmblem(2, motionReduced);

    fireEvent.pointerEnter(emblem());

    expect(pose()).toBe('rest');
  });

  test('is not startled by a rise of unread chats under reduced motion', async (): Promise<void> => {
    const { showUnread } = await renderEmblem(2, motionReduced);

    showUnread(3);

    expect(pose()).toBe('rest');
  });

  test('is startled when the unread chats rise', async (): Promise<void> => {
    const { showUnread } = await renderEmblem(2);

    showUnread(3);

    expect(pose()).toBe('startle');
  });

  test('is not startled when the unread chats fall', async (): Promise<void> => {
    const { showUnread } = await renderEmblem(2);

    showUnread(1);

    expect(pose()).toBe('rest');
  });

  test('is not startled when the unread chats first load', async (): Promise<void> => {
    const { showUnread } = await renderEmblem(null);

    showUnread(3);

    expect(pose()).toBe('rest');
  });

  test('is startled when the pointer enters it', async (): Promise<void> => {
    await renderEmblem();

    fireEvent.pointerEnter(emblem());

    expect(pose()).toBe('startle');
  });

  test('blinks while startled at 550 ms', async (): Promise<void> => {
    const { scheduler } = await renderEmblem(null, motionAllowed, () => 1);
    fireEvent.pointerEnter(emblem());

    act(() => {
      scheduler.pass(emblemTiming.startleBlinkAt);
    });

    expect(pose()).toBe('startleBlink');
  });

  test('returns to rest 900 ms after a startle', async (): Promise<void> => {
    const { scheduler } = await renderEmblem(null, motionAllowed, () => 1);
    fireEvent.pointerEnter(emblem());

    act(() => {
      scheduler.pass(emblemTiming.startleEndsAt);
    });

    expect(pose()).toBe('rest');
  });

  test('is startled when an alert with text is appended to the page', async (): Promise<void> => {
    await renderEmblem();
    const alert = appendedAlert('The change was not saved.');

    await appendToPage(alert);

    expect(pose()).toBe('startle');
  });

  test('is not startled when an empty alert region appears', async (): Promise<void> => {
    await renderEmblem();
    const region = appendedAlert(null);

    await appendToPage(region);

    expect(pose()).toBe('rest');
  });

  test('is not startled when the text of a shown alert changes', async (): Promise<void> => {
    const { scheduler } = await renderEmblem(null, motionAllowed, () => 1);
    const shown = appendedAlert('The change was not saved.');
    await appendToPage(shown);
    act(() => {
      scheduler.pass(emblemTiming.startleEndsAt);
    });
    const text = shown.firstChild;

    await act(async () => {
      if (text !== null) {
        text.nodeValue = 'Изменение не сохранено.';
      }
      await Promise.resolve();
    });

    expect(shown.textContent).toBe('Изменение не сохранено.');
    expect(pose()).toBe('rest');
  });

  test('opens its eyes when startled again during the startle blink', async (): Promise<void> => {
    const { scheduler } = await renderEmblem(null, motionAllowed, () => 1);
    fireEvent.pointerEnter(emblem());
    act(() => {
      scheduler.pass(emblemTiming.startleBlinkAt);
    });

    fireEvent.pointerEnter(emblem());

    expect(pose()).toBe('startle');
  });

  test('is startled when a failed save raises an alert', async (): Promise<void> => {
    await renderEmblem();

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByRole('alert').textContent).toBe('The change was not saved.');
    await waitFor(() => {
      expect(pose()).toBe('startle');
    });
  });
});
