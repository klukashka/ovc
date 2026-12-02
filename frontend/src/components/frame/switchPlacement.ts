export type SwitchPlacement = 'alone' | 'strip';

export const switchGroupClass: Readonly<Record<SwitchPlacement, string>> = {
  alone: 'flex rounded-sm bg-hover p-0.5',
  strip: 'flex',
};
