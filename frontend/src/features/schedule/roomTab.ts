import { createContext, useContext } from 'react';

export interface RoomTab {
  readonly navigate: (url: string, boardProof?: string, isCurrent?: () => boolean) => boolean;
  readonly close: () => void;
}

export type OpenRoomTab = () => RoomTab | null;

export const openBrowserRoomTab: OpenRoomTab = () => {
  const opened = window.open('about:blank', '_blank');
  if (opened === null) {
    return null;
  }
  opened.opener = null;
  let stopBoardHandoff: (() => void) | undefined;
  return {
    navigate: (url, boardProof, isCurrent): boolean => {
      if (opened.closed) {
        return false;
      }
      try {
        const target = new URL(url);
        opened.location.replace(url);
        if (target.protocol === 'https:' && boardProof !== undefined && /^[A-Za-z0-9_-]{43}$/.test(boardProof)) {
          stopBoardHandoff = deliverBoardProof(opened, target.origin, boardProof, isCurrent);
        }
      } catch {
        return false;
      }
      return true;
    },
    close: (): void => {
      stopBoardHandoff?.();
      opened.close();
    },
  };
};

function deliverBoardProof(
  opened: Window,
  origin: string,
  proof: string,
  isCurrent: (() => boolean) | undefined,
): () => void {
  const deadline = performance.now() + 60_000;
  const timer = window.setInterval(() => {
    if (opened.closed || performance.now() >= deadline || isCurrent?.() === false) {
      stop();
      return;
    }
    opened.postMessage({ type: 'ovc-room-board-proof', proof }, origin);
  }, 300);
  const stop = (): void => {
    window.clearInterval(timer);
    window.removeEventListener('pagehide', stop);
  };
  window.addEventListener('pagehide', stop, { once: true });
  return stop;
}

export const RoomTabContext = createContext<OpenRoomTab>(openBrowserRoomTab);

export function useOpenRoomTab(): OpenRoomTab {
  return useContext(RoomTabContext);
}
