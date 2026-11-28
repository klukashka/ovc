import type { TFunction } from 'i18next';

import type { TutorHome } from './api.ts';

type UnreadChannel = TutorHome['unread_channels']['items'][number];

export function unreadChannelLabel(t: TFunction, channel: UnreadChannel): string {
  if (channel.label_kind === 'former_student' || channel.label_kind === 'removed_student') {
    return t(`lesson.${channel.label_kind}`);
  }
  return channel.label_kind === 'deleted_user' || channel.label === null ? t('today.deletedUser') : channel.label;
}
