import type { ReactElement } from 'react';
import { type IconProps, Outline } from './icons.tsx';

export function RepeatIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M2.5 7.5V7a3 3 0 0 1 3-3h7M10.5 2l2 2-2 2" />
      <path d="M13.5 8.5V9a3 3 0 0 1-3 3h-7M5.5 14l-2-2 2-2" />
    </Outline>
  );
}
