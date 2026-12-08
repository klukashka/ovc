import type { ReactElement } from 'react';

import { type IconProps, Outline } from './icons.tsx';

function Cloud(): ReactElement {
  return <path d="M4.5 13a3 3 0 0 1-.4-6A4 4 0 0 1 11.8 6.6 3.2 3.2 0 0 1 11.5 13Z" />;
}

export function CloudUpIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <Cloud />
      <path d="M8 11.2V8M6.6 9.4 8 8l1.4 1.4" />
    </Outline>
  );
}

export function CloudCheckIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <Cloud />
      <path d="M6.3 9.8l1.2 1.2 2.3-2.6" />
    </Outline>
  );
}
