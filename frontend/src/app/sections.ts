import type { ReactElement } from 'react';

import {
  type IconProps,
  CalendarIcon,
  FolderIcon,
  WalletIcon,
  ChatIcon,
  GroupIcon,
  HomeIcon,
  SettingsIcon,
  StudentIcon,
  SunIcon,
  TaskIcon,
  TutorIcon,
} from '../components/ui/icons.tsx';

export type Role = 'tutor' | 'student';

export type SectionKey =
  | 'today'
  | 'home'
  | 'schedule'
  | 'students'
  | 'groups'
  | 'homework'
  | 'library'
  | 'messages'
  | 'finances'
  | 'programs'
  | 'tutors'
  | 'settings';

export interface Section {
  readonly key: SectionKey;
  readonly to: string;
  readonly matches: readonly string[];
  readonly Icon: (props: IconProps) => ReactElement;
}

const settings: Section = { key: 'settings', to: '/settings/profile', matches: ['/settings'], Icon: SettingsIcon };

export const roleSections: Readonly<Record<Role, readonly Section[]>> = {
  tutor: [
    { key: 'today', to: '/today', matches: ['/today'], Icon: SunIcon },
    { key: 'schedule', to: '/schedule', matches: ['/schedule', '/lessons'], Icon: CalendarIcon },
    {
      key: 'library',
      to: '/homework/library',
      matches: ['/homework/library', '/homework/templates', '/bank'],
      Icon: FolderIcon,
    },
    {
      key: 'homework',
      to: '/homework/issued',
      matches: ['/homework/issued', '/homework/review', '/homework/new-task', '/homework/issue'],
      Icon: TaskIcon,
    },
    { key: 'students', to: '/students', matches: ['/students'], Icon: StudentIcon },
    { key: 'groups', to: '/groups', matches: ['/groups'], Icon: GroupIcon },
    { key: 'messages', to: '/messages', matches: ['/messages'], Icon: ChatIcon },
    { key: 'finances', to: '/finances', matches: ['/finances'], Icon: WalletIcon },
  ],
  student: [
    { key: 'home', to: '/home', matches: ['/home'], Icon: HomeIcon },
    { key: 'schedule', to: '/schedule', matches: ['/schedule', '/lessons'], Icon: CalendarIcon },
    { key: 'homework', to: '/homework', matches: ['/homework'], Icon: TaskIcon },
    { key: 'programs', to: '/programs', matches: ['/programs'], Icon: FolderIcon },
    { key: 'messages', to: '/messages', matches: ['/messages'], Icon: ChatIcon },
    { key: 'tutors', to: '/tutors', matches: ['/tutors'], Icon: TutorIcon },
  ],
};

export const trailingSections: readonly Section[] = [settings];

export function isCurrent(section: Section, pathname: string): boolean {
  return section.matches.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export type SectionCounts = Readonly<Partial<Record<SectionKey, number>>>;

export function hasNews(counts: SectionCounts): boolean {
  return Object.values(counts).some((count) => count > 0);
}

function sectionsOf(role: Role, keys: readonly SectionKey[]): readonly Section[] {
  return roleSections[role].filter((section) => keys.includes(section.key));
}

export const barSections: Readonly<Record<Role, readonly Section[]>> = {
  tutor: sectionsOf('tutor', ['today', 'schedule', 'homework', 'messages']),
  student: sectionsOf('student', ['home', 'schedule', 'homework', 'messages']),
};

export const sheetSections: Readonly<Record<Role, readonly Section[]>> = {
  tutor: sectionsOf('tutor', ['library', 'students', 'groups', 'finances']),
  student: sectionsOf('student', ['programs', 'tutors']),
};
