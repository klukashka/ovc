import type { ReactElement, RefObject } from 'react';

export function ProgramVideo({
  url,
  positionRef,
  onError,
}: {
  readonly url: string;
  readonly positionRef: RefObject<number>;
  readonly onError: () => void;
}): ReactElement {
  return (
    <video
      className="w-full rounded-md"
      controls
      playsInline
      src={url}
      onError={onError}
      onTimeUpdate={(event) => {
        positionRef.current = event.currentTarget.currentTime;
      }}
      onLoadedMetadata={(event) => {
        event.currentTarget.currentTime = positionRef.current;
      }}
    />
  );
}
