import type { ReactElement } from 'react';
const paths = {
  books: 'M3 4h4v16H3zM7 6h4v14H7zM13 5l4-1 4 15-4 1z',
  edit: 'M11 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-6M17 3a2.6 2.6 0 0 1 4 4L11 17l-5 1 1-5zM15 5l4 4',
  right: 'M4 12H20M14 6l6 6-6 6',
  down: 'M12 4v16m-6-6 6 6 6-6',
  chev: 'M9 5l7 7-7 7',
  camera: 'M4 5H14Q16 5 16 7V17Q16 19 14 19H4Q2 19 2 17V7Q2 5 4 5ZM16 10l6-3v10l-6-3',
  check: 'M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9M8 11l4 4L22 4',
  chat: 'M3 16V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v7a4 4 0 0 1-4 4H9l-6 3v-5ZM8 9h8m-8 4h5',
  calendar: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM3 10h18M8 3v4m8-4v4m-9 8h2m4 0h2',
  wallet: 'M3 7V6a2 2 0 0 1 2-2h13v4M3 6v12a2 2 0 0 0 2 2h16V8H5a2 2 0 0 1-2-2Zm18 6h-5a2 2 0 0 0 0 4h5',
  mic: 'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 10a7 7 0 0 0 14 0M12 17v5',
};
export function TourIcon({ name }: { readonly name: keyof typeof paths }): ReactElement {
  return (
    <svg
      className="ic"
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
