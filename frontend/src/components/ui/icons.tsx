import type { ReactElement, ReactNode } from 'react';

export interface IconProps {
  readonly size?: number;
}

export function Outline({ size, children }: IconProps & { readonly children: ReactNode }): ReactElement {
  return (
    <svg
      width={size ?? 16}
      height={size ?? 16}
      data-outline-icon=""
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.3}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export function ChevronDownIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M4 6l4 4 4-4" />
    </Outline>
  );
}

export function MoreIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <circle cx="3.5" cy="8" r="0.6" />
      <circle cx="8" cy="8" r="0.6" />
      <circle cx="12.5" cy="8" r="0.6" />
    </Outline>
  );
}

export function SunIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <circle cx="8" cy="8" r="3" />
      <path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1" />
    </Outline>
  );
}

export function MoonIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M13.5 9.5A5.5 5.5 0 0 1 6.5 2.5a5.5 5.5 0 1 0 7 7Z" />
    </Outline>
  );
}

export function SystemIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <rect x="1.5" y="2.5" width="13" height="9" rx="1.5" />
      <path d="M5.5 14h5M8 11.5V14" />
    </Outline>
  );
}

export function HomeIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M2.5 7 8 2.5 13.5 7v6a.5.5 0 0 1-.5.5H9.5V10h-3v3.5H3a.5.5 0 0 1-.5-.5Z" />
    </Outline>
  );
}

export function CalendarIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <rect x="2" y="3" width="12" height="11" rx="1.5" />
      <path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" />
    </Outline>
  );
}

export function StudentIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <circle cx="8" cy="5" r="2.75" />
      <path d="M3 14c.5-2.7 2.5-4.2 5-4.2s4.5 1.5 5 4.2" />
    </Outline>
  );
}

export function GroupIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <circle cx="8" cy="5.5" r="2.2" />
      <path d="M4.3 13.5c.4-2 1.8-3.2 3.7-3.2s3.3 1.2 3.7 3.2" />
      <circle cx="3.2" cy="6.3" r="1.5" />
      <path d="M1 12c.2-1.4 1-2.3 2.3-2.5" />
      <circle cx="12.8" cy="6.3" r="1.5" />
      <path d="M15 12c-.2-1.4-1-2.3-2.3-2.5" />
    </Outline>
  );
}

export function TaskIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <rect x="2.5" y="2" width="11" height="12" rx="1.5" />
      <path d="M5 6l1.2 1.2L8.5 5M5 10.5h6" />
    </Outline>
  );
}

export function ChatIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M2.5 3.5h11v7.5H7l-3 2.5V11H2.5Z" />
    </Outline>
  );
}

export function WalletIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M14 7V5H3a1.5 1.5 0 0 1 0-3h9v3M1.5 3.5v9A1.5 1.5 0 0 0 3 14h11v-3" />
      <path d="M14.5 7H11a2 2 0 0 0 0 4h3.5z" />
    </Outline>
  );
}

export function TutorIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M2 3.5h4.5a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 0-1.5-1.5H2ZM14 3.5H9.5A1.5 1.5 0 0 0 8 5v8.5A1.5 1.5 0 0 1 9.5 12H14Z" />
    </Outline>
  );
}

export function SettingsIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M2.5 4h6M11.5 4h2M2.5 8h2M7.5 8h6M2.5 12h7M12.5 12h1" />
      <circle cx="10" cy="4" r="1.5" />
      <circle cx="6" cy="8" r="1.5" />
      <circle cx="11" cy="12" r="1.5" />
    </Outline>
  );
}

export function SidebarIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <rect x="2" y="2.5" width="12" height="11" rx="1.5" />
      <path d="M6 2.5v11" />
    </Outline>
  );
}

export function ArrowLeftIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M13 8H3M7 4L3 8l4 4" />
    </Outline>
  );
}

export function ArrowUpIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M8 13V3M4 7l4-4 4 4" />
    </Outline>
  );
}

export function ArrowDownIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M8 3v10M4 9l4 4 4-4" />
    </Outline>
  );
}

export function UploadIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M8 10V2M4.5 5.5 8 2l3.5 3.5M2.5 10v3a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-3" />
    </Outline>
  );
}

export function ChevronLeftIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M10 4l-4 4 4 4" />
    </Outline>
  );
}

export function ChevronRightIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M6 4l4 4-4 4" />
    </Outline>
  );
}

export function DashIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M4 8h8" />
    </Outline>
  );
}

export function CheckIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M3.5 8.5l3 3 6-7" />
    </Outline>
  );
}

export function CrossIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
    </Outline>
  );
}

export function WarningIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M8 2.5 14 13H2Z" />
      <path d="M8 6.5v3M8 11.3v.2" />
    </Outline>
  );
}

export function DoorIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M4 14V2.5h8V14M2.5 14h11" />
      <path d="M9.5 8.5v-1" />
    </Outline>
  );
}

export function ClockIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 4.5V8l2.5 1.5" />
    </Outline>
  );
}

export function EyeIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8Z" />
      <circle cx="8" cy="8" r="2" />
    </Outline>
  );
}

export function AttachIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M13.5 7.5l-5.6 5.6a2.5 2.5 0 01-3.5-3.5l6-6a1.75 1.75 0 012.5 2.5l-6 6a1 1 0 01-1.4-1.4l5.3-5.3" />
    </Outline>
  );
}

export function FileKindIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M9 2H4.5A1.5 1.5 0 003 3.5v9A1.5 1.5 0 004.5 14h7a1.5 1.5 0 001.5-1.5V6L9 2zM9 2v4h4" />
    </Outline>
  );
}

export function DocumentIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M9 2H4.5A1.5 1.5 0 003 3.5v9A1.5 1.5 0 004.5 14h7a1.5 1.5 0 001.5-1.5V6L9 2zM9 2v4h4" />
      <path d="M5.5 9h5M5.5 11.5h3.5" />
    </Outline>
  );
}

export function ImageIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <rect x="2" y="3" width="12" height="10" rx="1.5" />
      <circle cx="5.75" cy="6.25" r="1" />
      <path d="M14 10.5l-3.5-3.5L4 13" />
    </Outline>
  );
}

export function SearchIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <circle cx="7" cy="7" r="4.5" />
      <path d="M10.5 10.5 14 14" />
    </Outline>
  );
}

export function BasketIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M2.5 6h11l-1.2 7H3.7Z" />
      <path d="M5.5 6 8 2.5 10.5 6" />
    </Outline>
  );
}

export function PlusIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M8 3v10M3 8h10" />
    </Outline>
  );
}

export function FilterOffIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M2.5 3h11L9.2 8.2v4.3l-2.4-1.2V8.2Z" />
      <path d="M2.5 13.5l11-11" />
    </Outline>
  );
}

export function BankIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M2.5 6 8 3l5.5 3" />
      <path d="M4 7v5M8 7v5M12 7v5M2.5 13.5h11" />
    </Outline>
  );
}

export function RefreshIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M13 8a5 5 0 1 1-1.5-3.6" />
      <path d="M12 2.5v2.4H9.6" />
    </Outline>
  );
}

export function EyeOffIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8Z" />
      <path d="M2.5 13.5l11-11" />
    </Outline>
  );
}

export function DistributeIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M4 4v8M8 4v8M12 4v8" />
      <path d="M2.5 13.5h11" />
    </Outline>
  );
}

export function TrashIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M2.5 4h11M6 4V2.5h4V4" />
      <path d="M3.8 4l.7 9.5h7l.7-9.5M6.5 6.5v4.5M9.5 6.5v4.5" />
    </Outline>
  );
}

export function PencilIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M10.5 2.5l3 3-8 8H2.5v-3Z" />
      <path d="M9 4l3 3" />
    </Outline>
  );
}

export function UndoIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M5.5 3 2.5 6l3 3" />
      <path d="M2.5 6h7a4 4 0 0 1 0 8H7" />
    </Outline>
  );
}

export function FolderIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M2 4.5V12.5a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1H8L6.5 3.5H3a1 1 0 0 0-1 1Z" />
    </Outline>
  );
}

export function DownloadIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M8 2.5v8M4.5 7 8 10.5 11.5 7" />
      <path d="M2.5 13.5h11" />
    </Outline>
  );
}

export function UnpinIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M6 2.5h4M7 2.5v3.5L4.5 9h7L9 6V2.5M8 9v4.5" />
      <path d="M2.5 2.5l11 11" />
    </Outline>
  );
}

export function LessonIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <rect x="1.5" y="4" width="9" height="8" rx="1.5" />
      <path d="M10.5 7 14.5 4.5v7L10.5 9" />
    </Outline>
  );
}

export function SendIcon(props: IconProps): ReactElement {
  return (
    <Outline {...props}>
      <path d="M14 2 2 7l5 2 2 5 5-12Z" />
      <path d="M14 2 7 9" />
    </Outline>
  );
}
