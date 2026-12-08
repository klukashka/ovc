import { type ReactElement, createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useScheduler } from '../../app/clock.ts';
import { useMediaQuery } from '../../app/context.ts';
import { cOrigin, emblemBox, headingLineHeightInEm, literata, markWidth, vOrigin } from './emblemBox.ts';

export type RandomSource = () => number;

export const EmblemRandomContext = createContext<RandomSource>(Math.random);

export const reducedMotionQuery = '(prefers-reduced-motion: reduce)';

export const emblemTiming = {
  shortestBlinkGap: 4000,
  blinkGapSpread: 4000,
  blink: 120,
  startleBlinkAt: 550,
  startleEndsAt: 900,
} as const;

const pupilRadiusInEm = 0.07;
const gazeShareOfHalfBowl = 0.16;
const cBowlCentreShareOfHeight = 0.47;
const cBowlWidthShareOfHeight = 0.94;

const lineHeight = headingLineHeightInEm * literata.unitsPerEm;
const baselineFromTop = (lineHeight - literata.ascent - literata.descent) / 2 + literata.ascent;

interface Eye {
  readonly key: string;
  readonly centreX: number;
  readonly centreY: number;
  readonly towardBeak: number;
}

function oEye(): Eye {
  const { left, right, bottom, top } = literata.o;
  return {
    key: 'o',
    centreX: (left + right) / 2,
    centreY: -(top + bottom) / 2,
    towardBeak: (gazeShareOfHalfBowl * (right - left)) / 2,
  };
}

function cEye(): Eye {
  const { left, bottom, top } = literata.c;
  const height = top - bottom;
  return {
    key: 'c',
    centreX: cOrigin + left + cBowlCentreShareOfHeight * height,
    centreY: -(top + bottom) / 2,
    towardBeak: -(gazeShareOfHalfBowl * cBowlWidthShareOfHeight * height) / 2,
  };
}

const letters = [
  { letter: 'O', x: 0 },
  { letter: 'V', x: vOrigin },
  { letter: 'C', x: cOrigin },
] as const;

const eyes: readonly Eye[] = [oEye(), cEye()];

const viewBox = [0, -baselineFromTop, markWidth, lineHeight].map(String).join(' ');

export type EmblemPose = 'rest' | 'blink' | 'startle' | 'startleBlink';

interface Motion {
  readonly startled: boolean;
  readonly blinking: boolean;
}

function poseOf({ startled, blinking }: Motion): EmblemPose {
  if (startled) {
    return blinking ? 'startleBlink' : 'startle';
  }
  return blinking ? 'blink' : 'rest';
}

const pupilTransforms: Readonly<Record<EmblemPose, (eye: Eye) => string>> = {
  rest: (eye) => `translateX(${String(eye.towardBeak)}px)`,
  blink: (eye) => `translateX(${String(eye.towardBeak)}px) scaleY(0.12)`,
  startle: () => 'scale(1.18)',
  startleBlink: () => 'scale(1.18, 0.12)',
};

const pupilTransitionMilliseconds: Readonly<Record<EmblemPose, number>> = {
  rest: 140,
  blink: 70,
  startle: 80,
  startleBlink: 70,
};

const alertSelector = '[role="alert"]';

function spoken(alert: Element): boolean {
  return alert.textContent.trim() !== '';
}

function addedAlerts(record: MutationRecord): readonly Element[] {
  return [...record.addedNodes].flatMap((node) =>
    node instanceof Element
      ? [...(node.matches(alertSelector) ? [node] : []), ...node.querySelectorAll(alertSelector)]
      : [],
  );
}

function enclosingAlert(record: MutationRecord): Element | null {
  if (record.addedNodes.length === 0 || !(record.target instanceof Element)) {
    return null;
  }
  return record.target.closest(alertSelector);
}

function raisesAlert(record: MutationRecord): boolean {
  const enclosing = enclosingAlert(record);
  return [...(enclosing === null ? [] : [enclosing]), ...addedAlerts(record)].some(spoken);
}

function useBlinking(still: boolean, setBlinking: (blinking: boolean) => void): void {
  const scheduler = useScheduler();
  const random = useContext(EmblemRandomContext);
  useEffect(() => {
    if (still) {
      return undefined;
    }
    let cancelGap = (): void => undefined;
    let cancelOpen = (): void => undefined;
    const arm = (): void => {
      cancelGap = scheduler.schedule(emblemTiming.shortestBlinkGap + random() * emblemTiming.blinkGapSpread, () => {
        setBlinking(true);
        cancelOpen = scheduler.schedule(emblemTiming.blink, () => {
          setBlinking(false);
          arm();
        });
      });
    };
    arm();
    return (): void => {
      cancelGap();
      cancelOpen();
      setBlinking(false);
    };
  }, [still, scheduler, random, setBlinking]);
}

function useStartle(still: boolean, setMotion: (update: (motion: Motion) => Motion) => void): () => void {
  const scheduler = useScheduler();
  const pending = useRef(new Set<() => void>());
  useEffect(() => {
    const timers = pending.current;
    return (): void => {
      timers.forEach((cancel) => {
        cancel();
      });
      timers.clear();
    };
  }, []);
  return useCallback((): void => {
    if (still) {
      return;
    }
    const timers = pending.current;
    timers.forEach((cancel) => {
      cancel();
    });
    timers.clear();
    setMotion(() => ({ startled: true, blinking: false }));
    const later = (milliseconds: number, update: (motion: Motion) => Motion): void => {
      timers.add(
        scheduler.schedule(milliseconds, () => {
          setMotion(update);
        }),
      );
    };
    later(emblemTiming.startleBlinkAt, (motion) => ({ ...motion, blinking: true }));
    later(emblemTiming.startleBlinkAt + emblemTiming.blink, (motion) => ({ ...motion, blinking: false }));
    later(emblemTiming.startleEndsAt, (motion) => ({ ...motion, startled: false }));
  }, [still, scheduler, setMotion]);
}

function useStartledByUnreadRise(unread: number | null, startle: () => void): void {
  const seen = useRef(unread);
  useEffect(() => {
    const before = seen.current;
    seen.current = unread;
    if (before !== null && unread !== null && unread > before) {
      startle();
    }
  }, [unread, startle]);
}

function useStartledByAlerts(still: boolean, startle: () => void): void {
  useEffect(() => {
    if (still) {
      return undefined;
    }
    const observer = new MutationObserver((records) => {
      if (records.some(raisesAlert)) {
        startle();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return (): void => {
      observer.disconnect();
    };
  }, [still, startle]);
}

export function Emblem({
  unread,
  className,
}: {
  readonly unread: number | null;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  const still = useMediaQuery(reducedMotionQuery);
  const [motion, setMotion] = useState<Motion>({ startled: false, blinking: false });
  const setBlinking = useCallback((blinking: boolean): void => {
    setMotion((current) => ({ ...current, blinking }));
  }, []);
  useBlinking(still, setBlinking);
  const startle = useStartle(still, setMotion);
  useStartledByUnreadRise(unread, startle);
  useStartledByAlerts(still, startle);
  const pose = still ? 'rest' : poseOf(motion);
  return (
    <svg
      role="img"
      aria-label={t('app.name')}
      data-emblem-pose={pose}
      viewBox={viewBox}
      width={emblemBox.width}
      height={emblemBox.height}
      overflow="visible"
      onPointerEnter={startle}
      className={className}
    >
      <g aria-hidden="true" fill="currentColor">
        {letters.map(({ letter, x }) => (
          <text key={letter} x={x} y={0} fontSize={literata.unitsPerEm}>
            {letter}
          </text>
        ))}
        {eyes.map((eye) => (
          <circle
            key={eye.key}
            data-emblem-pupil={eye.key}
            cx={eye.centreX}
            cy={eye.centreY}
            r={pupilRadiusInEm * literata.unitsPerEm}
            style={{
              transformBox: 'fill-box',
              transformOrigin: 'center',
              transform: pupilTransforms[pose](eye),
              transition: `transform ${String(pupilTransitionMilliseconds[pose])}ms ease-out`,
            }}
          />
        ))}
      </g>
    </svg>
  );
}
