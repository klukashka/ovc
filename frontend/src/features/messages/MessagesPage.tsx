import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type CSSProperties,
  type RefObject,
  type ReactElement,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Link, useParams, useLocation } from 'react-router';

import { useScheduler } from '../../app/clock.ts';
import {
  type ElementWidth,
  type ElementWidthSource,
  phoneLayoutQuery,
  useMediaQuery,
  useElementWidth,
  useObservedElementWidth,
  usePreferences,
} from '../../app/context.ts';
import { PanelSeparator } from '../../components/frame/PanelSeparator.tsx';
import {
  type PanelWidth,
  chatListBounds,
  effectiveListWidth,
  paneLayout,
  parsedWidth,
  serializedWidth,
} from '../../components/frame/panelWidths.ts';
import { preferenceKeys } from '../../lib/preferences/store.ts';
import { backButtonClass } from '../../components/ui/BackButton.tsx';
import { ArrowLeftIcon } from '../../components/ui/icons.tsx';
import { Tooltip } from '../../components/ui/Tooltip.tsx';
import { FocusedNotice } from '../../components/ui/LiveNotice.tsx';
import { DelayedLoading, LoadFailed } from '../../components/ui/LoadState.tsx';
import { Page } from '../../components/ui/Page.tsx';
import { asApiError, useApiClient } from '../../lib/api/client.ts';
import { useSignedInAccount } from '../../lib/api/session.ts';
import { fetchChannel } from './api.ts';
import { ChannelList } from './ChannelList.tsx';
import { Conversation } from './Conversation.tsx';
import { scheduleChatReads } from './refetch.ts';
import { channelFilter, channelFilterSearch } from './filters.ts';
import { channelKey } from './keys.ts';
import { evictChannel } from './cache.ts';
import { type ChatTexts, useChatTexts } from './translations.ts';

function ChannelConversation({
  id,
  texts,
  back,
  phone,
}: {
  readonly id: string;
  readonly texts: ChatTexts;
  readonly back: ReactNode;
  readonly phone: boolean;
}): ReactElement {
  const client = useApiClient();
  const cache = useQueryClient();
  const scheduler = useScheduler();
  const [gone, setGone] = useState(false);
  const [seen, setSeen] = useState(false);
  const query = useQuery({
    queryKey: channelKey(id),
    queryFn: ({ signal }) => fetchChannel(client, id, signal),
    retry: false,
    enabled: !gone,
    refetchOnMount: 'always',
  });
  const unavailable = useCallback((): void => {
    setGone(true);
    evictChannel(cache, id);
    scheduleChatReads(cache, scheduler);
  }, [cache, id, scheduler]);
  if (!seen && query.isSuccess && query.isFetchedAfterMount) setSeen(true);
  const notFound = query.isError && asApiError(query.error).status === 404;
  if (notFound && !gone) setGone(true);
  useEffect(() => {
    if (notFound) {
      evictChannel(cache, id);
      scheduleChatReads(cache, scheduler);
    }
  }, [notFound, cache, id, scheduler]);
  if (notFound || gone)
    return (
      <>
        {back}
        {seen ? <FocusedNotice message={texts.unavailable} /> : <MissingChannel />}
      </>
    );
  if (seen && query.data !== undefined)
    return (
      <Conversation
        revision={query.dataUpdatedAt}
        channel={query.data}
        texts={texts}
        back={back}
        phone={phone}
        onUnavailable={unavailable}
        channelError={query.isError ? asApiError(query.error) : null}
        refreshChannel={() => query.refetch()}
      />
    );
  if (query.isError)
    return (
      <>
        {back}
        <LoadFailed
          error={asApiError(query.error)}
          onRetry={() => {
            void query.refetch();
          }}
        />
      </>
    );
  return (
    <>
      {back}
      <DelayedLoading />
    </>
  );
}

function usePaneSwitchFocus(
  root: RefObject<HTMLDivElement | null>,
  panes: 'one' | 'two',
  width: ElementWidth,
  channelId: string | undefined,
  phone: boolean,
): void {
  const previous = useRef({ panes, width, phone });
  const part = useRef('other');
  const scrollTop = useRef(0);
  useLayoutEffect((): (() => void) => {
    const element = root.current;
    const note = (event: FocusEvent): void => {
      part.current =
        event.target instanceof Element && element?.contains(event.target) === true
          ? (event.target.closest('[data-messages-part]')?.getAttribute('data-messages-part') ?? 'other')
          : 'other';
    };
    const scrolled = (event: Event): void => {
      if (
        event.target instanceof HTMLElement &&
        event.target.matches('[data-chat-list-scroll]') &&
        event.target.closest('[hidden]') === null
      )
        scrollTop.current = event.target.scrollTop;
    };
    document.addEventListener('focusin', note);
    element?.addEventListener('scroll', scrolled, true);
    return (): void => {
      document.removeEventListener('focusin', note);
      element?.removeEventListener('scroll', scrolled, true);
    };
  }, [root]);
  useLayoutEffect((): void => {
    const before = previous.current;
    previous.current = { panes, width, phone };
    if ((before.panes === panes && before.phone === phone) || before.width === 'unmeasured') return;
    const element = root.current;
    if (panes === 'two' && !before.phone) {
      const scroller = element?.querySelector<HTMLElement>('[data-chat-list-scroll]');
      if (scroller !== null && scroller !== undefined) scroller.scrollTop = scrollTop.current;
    }
    if (part.current === 'other') return;
    const active = document.activeElement;
    const lost =
      active === null ||
      active === document.body ||
      !active.isConnected ||
      active.closest('[hidden]') !== null ||
      active.getClientRects().length === 0;
    if (!lost) return;
    const heading =
      element?.querySelector<HTMLElement>('[data-messages-part="conversation"] h2') ??
      document.querySelector<HTMLElement>('main h1');
    if (panes === 'one' && part.current === 'list') {
      const target = element?.querySelector<HTMLElement>(
        channelId === undefined ? 'button[aria-pressed="true"]' : '[data-messages-part="back"]',
      );
      target?.focus({ preventScroll: true });
    } else if (panes === 'two' && part.current === 'back') {
      const row = [...(element?.querySelectorAll<HTMLElement>('[data-messages-part="list"] [data-row]') ?? [])]
        .find((candidate): boolean => candidate.dataset.row === channelId)
        ?.querySelector<HTMLAnchorElement>('a');
      (row ?? heading)?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: 'nearest' });
    } else if (part.current === 'conversation') heading?.focus({ preventScroll: true });
  }, [panes, width, channelId, root, phone]);
}

function BackToList({ label }: { readonly label: string }): ReactElement {
  const location = useLocation();
  return (
    <Tooltip text={label}>
      <Link
        to={`/messages${channelFilterSearch(channelFilter(location.search))}`}
        aria-label={label}
        data-messages-part="back"
        className={backButtonClass}
      >
        <ArrowLeftIcon size={20} />
      </Link>
    </Tooltip>
  );
}

function MissingChannel(): ReactElement {
  const { texts } = useChatTexts();
  return <FocusedNotice message={texts?.notFound ?? ''} />;
}

function paneWidth(width: ElementWidth): ElementWidth {
  return width === 'unmeasured' ? width : width >= 760 ? 760 : 0;
}

function ChatListSeparator({
  root,
  widths,
  savedWidth,
  label,
  onChange,
}: {
  readonly root: RefObject<HTMLDivElement | null>;
  readonly widths: ElementWidthSource;
  readonly savedWidth: PanelWidth;
  readonly label: string;
  readonly onChange: (width: PanelWidth) => void;
}): ReactElement {
  const available = useElementWidth(widths);
  const effective = effectiveListWidth(savedWidth, available);
  return (
    <PanelSeparator
      label={label}
      panelId="messages-list"
      value={effective}
      saved={savedWidth}
      bounds={chatListBounds}
      {...(available === 'unmeasured' ? {} : { limit: Math.max(280, Math.min(480, Math.floor(available - 480))) })}
      root={root}
      variable="--chat-list-width"
      onChange={onChange}
    />
  );
}

function MessagesContent({ texts }: { readonly texts: ChatTexts }): ReactElement {
  const { channelId } = useParams();
  const phone = useMediaQuery(phoneLayoutQuery);
  const root = useRef<HTMLDivElement>(null);
  const widths = useObservedElementWidth(root);
  const available = useElementWidth(widths, paneWidth);
  const panes = paneLayout(available, phone);
  const two = panes === 'two';
  const preferences = usePreferences();
  const [savedWidth, setSavedWidth] = useState((): PanelWidth =>
    parsedWidth(preferences.read(preferenceKeys.chatListWidth), chatListBounds),
  );
  usePaneSwitchFocus(root, panes, available, channelId, phone);
  const me = useSignedInAccount();
  return (
    <div
      ref={root}
      data-messages-layout={panes}
      style={{ '--chat-list-width': `${String(savedWidth)}px` } as CSSProperties}
      className={
        !phone
          ? `grid tablet:h-[calc(100dvh-(--spacing(45)))] desktop:-mx-2 desktop:h-[calc(100dvh-(--spacing(24)))] ${two ? 'grid-cols-[clamp(280px,min(var(--chat-list-width),100%_-_480px),480px)_minmax(0,1fr)]' : 'grid-cols-1'}`
          : channelId === undefined
            ? 'flex flex-col gap-3'
            : 'flex h-[calc(100dvh-(--spacing(4)))] flex-col'
      }
    >
      {!phone || channelId === undefined ? (
        <div
          id="messages-list"
          data-messages-part="list"
          hidden={!two && channelId !== undefined}
          className={`relative min-w-0 tablet:min-h-0 ${two ? 'border-r border-border pr-4' : ''}`}
        >
          <div data-chat-list-scroll="" className="tablet:h-full tablet:overflow-y-auto">
            <ChannelList texts={texts} />
          </div>
          {two ? (
            <ChatListSeparator
              label={texts.chatListWidth}
              savedWidth={savedWidth}
              root={root}
              widths={widths}
              onChange={(width): void => {
                setSavedWidth(width);
                preferences.write(preferenceKeys.chatListWidth, serializedWidth(width, chatListBounds));
              }}
            />
          ) : null}
        </div>
      ) : null}
      {channelId === undefined ? (
        two ? (
          <div
            data-messages-part="placeholder"
            className="flex min-h-0 min-w-0 flex-col items-center justify-center gap-1 pl-7 text-center"
          >
            <p>{texts.choose}</p>
            <p className="text-small text-text-muted">
              {me.role === 'student' ? texts.chooseHintStudent : texts.chooseHintTutor}
            </p>
          </div>
        ) : null
      ) : (
        <div
          data-messages-part="conversation"
          className={`flex min-h-0 min-w-0 flex-1 flex-col gap-3 ${two ? 'pl-7' : ''}`}
        >
          <ChannelConversation
            key={`${me.id}:${channelId}`}
            id={channelId}
            texts={texts}
            phone={phone}
            back={two ? null : <BackToList label={texts.back} />}
          />
        </div>
      )}
    </div>
  );
}

export function MessagesPage(): ReactElement {
  const { texts, failed, retry } = useChatTexts();
  const { channelId } = useParams();
  const phone = useMediaQuery(phoneLayoutQuery);
  return (
    <div className={phone && channelId !== undefined && texts !== null ? '[&>article>header]:sr-only' : undefined}>
      <Page width="fluid" {...(phone ? { title: 'section.chats' as const } : {})} titleHiddenOnDesktop>
        {failed ? <LoadFailed error={asApiError(undefined)} onRetry={retry} /> : null}
        {texts === null ? <DelayedLoading /> : <MessagesContent texts={texts} />}
      </Page>
    </div>
  );
}
