import type { ReactElement } from 'react';

import type { Me } from '../../lib/api/session.ts';
import type { ChannelItem } from './api.ts';
import { type ChatPresenceSnapshot, useChatSignals } from './presence.ts';
import type { ChatTexts } from './translations.ts';

export function PresenceSummary({
  presence,
  group,
  viewerRole,
  onlineLabel,
  membersLabel,
}: {
  readonly presence: ChatPresenceSnapshot;
  readonly group: boolean;
  readonly viewerRole: Me['role'];
  readonly onlineLabel: string;
  readonly membersLabel: string;
}): ReactElement | null {
  if (!group || viewerRole !== 'tutor' || presence.peers.length === 0) return null;
  return (
    <ul aria-label={membersLabel} className="flex flex-wrap gap-3 text-small">
      {presence.peers.map((peer) => (
        <li key={peer.id} className="min-w-0 [overflow-wrap:anywhere]">
          <span dir="auto">{peer.label}</span>
          {peer.online === true ? <span> · {onlineLabel}</span> : null}
        </li>
      ))}
    </ul>
  );
}

export function memberCountLine(texts: ChatTexts, language: string, members: number, online: number): string {
  const forms: Readonly<Record<Intl.LDMLPluralRule, string>> = {
    zero: texts.memberCountOther,
    one: texts.memberCountOne,
    two: texts.memberCountOther,
    few: texts.memberCountFew,
    many: texts.memberCountMany,
    other: texts.memberCountOther,
  };
  const count = forms[new Intl.PluralRules(language).select(members)].replace('{n}', String(members));
  return online > 0 ? `${count}, ${texts.onlineCount.replace('{m}', String(online))}` : count;
}

export function ChannelPresence({
  channel,
  me,
  revision,
  onlineLabel,
}: {
  readonly channel: ChannelItem;
  readonly me: Pick<Me, 'id' | 'role'>;
  readonly revision: string | number;
  readonly onlineLabel: string;
}): ReactElement | null {
  const presence = useChatSignals(channel, me.id, me.role, revision);
  return channel.kind === 'direct' && presence.peers.some((peer) => peer.online === true) ? (
    <span className="block text-small">{onlineLabel}</span>
  ) : null;
}
