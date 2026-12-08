import type { Me } from '../../lib/api/session.ts';
import type { LessonDetail } from './api.ts';
import type { LessonPhase } from './lessonTiming.ts';

export type JoinLabel = 'lesson.join' | 'lesson.joinStudent' | 'lesson.rejoin';

export type RoomOffer =
  | { readonly kind: 'none' }
  | { readonly kind: 'opensAt' }
  | { readonly kind: 'waitForTutor' }
  | { readonly kind: 'join'; readonly label: JoinLabel };

type RoomLesson = Pick<LessonDetail, 'status' | 'room_open'>;

function tutorOffer(phase: LessonPhase): RoomOffer {
  switch (phase) {
    case 'before':
      return { kind: 'opensAt' };
    case 'window':
      return { kind: 'join', label: 'lesson.join' };
    case 'live':
      return { kind: 'join', label: 'lesson.rejoin' };
    case 'past':
    case 'ended':
    case 'cancelled':
      return { kind: 'none' };
  }
}

function studentOffer(phase: LessonPhase, roomOpen: boolean): RoomOffer {
  switch (phase) {
    case 'before':
      return { kind: 'opensAt' };
    case 'window':
      return { kind: 'waitForTutor' };
    case 'live':
      return roomOpen ? { kind: 'join', label: 'lesson.joinStudent' } : { kind: 'waitForTutor' };
    case 'past':
    case 'ended':
    case 'cancelled':
      return { kind: 'none' };
  }
}

export function roomOfferOf(lesson: RoomLesson, phase: LessonPhase, role: Me['role']): RoomOffer {
  return role === 'tutor' ? tutorOffer(phase) : studentOffer(phase, lesson.room_open);
}

export type RoomSession =
  | { readonly kind: 'outside' }
  | { readonly kind: 'joining' }
  | { readonly kind: 'inTab'; readonly roomSeenOpen: boolean; readonly lastRead: number }
  | {
      readonly kind: 'embedded';
      readonly url: string;
      readonly entry: number;
      readonly roomSeenOpen: boolean;
      readonly lastRead: number;
    };

type EnteredRoom = Extract<RoomSession, { readonly kind: 'inTab' | 'embedded' }>;

export interface LessonRead {
  readonly lesson: RoomLesson;
  readonly issued: number;
}

function isEntered(session: RoomSession): session is EnteredRoom {
  return session.kind === 'inTab' || session.kind === 'embedded';
}

function isOver(lesson: RoomLesson): boolean {
  return lesson.status === 'ended' || lesson.status === 'cancelled';
}

function sessionAfterRoomState(entered: EnteredRoom, lesson: RoomLesson): RoomSession {
  if (lesson.room_open) {
    return entered.roomSeenOpen ? entered : { ...entered, roomSeenOpen: true };
  }
  return entered.roomSeenOpen ? { kind: 'outside' } : entered;
}

export function sessionAfterLessonChange(session: RoomSession, lesson: RoomLesson): RoomSession {
  if (!isEntered(session)) {
    return session;
  }
  return isOver(lesson) ? { kind: 'outside' } : sessionAfterRoomState(session, lesson);
}

export function sessionAfterLessonRead(session: RoomSession, read: LessonRead): RoomSession {
  if (!isEntered(session)) {
    return session;
  }
  if (isOver(read.lesson)) {
    return { kind: 'outside' };
  }
  if (read.issued <= session.lastRead) {
    return session;
  }
  return sessionAfterRoomState({ ...session, lastRead: read.issued }, read.lesson);
}

const loopbackHosts: ReadonlySet<string> = new Set(['127.0.0.1', '[::1]']);

export function isRoomAddress(url: string): boolean {
  if (!URL.canParse(url)) {
    return false;
  }
  const { protocol, hostname } = new URL(url);
  return protocol === 'https:' || (protocol === 'http:' && loopbackHosts.has(hostname));
}
