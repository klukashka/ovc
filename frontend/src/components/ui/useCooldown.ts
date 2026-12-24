import { useEffect, useState } from 'react';

function millisecondsToNextSecond(until: number, current: number): number {
  return ((until - current - 1) % 1000) + 1;
}

export function useCooldown(initialSeconds: number): readonly [number, (seconds: number) => void] {
  const [until, setUntil] = useState(() => Date.now() + initialSeconds * 1000);
  const [now, setNow] = useState(() => Date.now());
  const remaining = Math.max(0, Math.ceil((until - now) / 1000));

  useEffect(() => {
    let timer: number | undefined;
    function tick(): void {
      const current = Date.now();
      setNow(current);
      if (current < until) {
        timer = window.setTimeout(tick, millisecondsToNextSecond(until, current));
      }
    }
    tick();
    return (): void => {
      window.clearTimeout(timer);
    };
  }, [until]);

  function restart(seconds: number): void {
    const started = Date.now();
    setNow(started);
    setUntil(started + seconds * 1000);
  }

  return [remaining, restart];
}
