import type { ParseKeys } from 'i18next';
import { type ReactElement, type ReactNode, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { useRouteTitle } from '../../app/handles.ts';

export type PageWidth = 'fluid' | 'wide' | 'reading' | 'form';

export type TitleSize = 'title' | 'display';

const capMotion =
  'in-data-[cap-motion]:transition-[max-width,margin-inline-start] in-data-[cap-motion]:duration-(--duration-menu) in-data-[cap-motion]:ease-quiet';

const widthClass: Record<PageWidth, string> = {
  fluid: `mx-auto flex w-full max-w-[calc(var(--container-fluid)+var(--page-cap-growth,0px))] flex-col gap-6 ${capMotion}`,
  wide: `mx-auto flex w-full max-w-[calc(var(--container-wide)+var(--page-cap-growth,0px))] flex-col gap-6 ${capMotion}`,
  reading: `ms-[max(0px,calc((100%-var(--container-wide)-var(--page-cap-growth,0px))/2))] flex max-w-reading flex-col gap-6 ${capMotion}`,
  form: `ms-[max(0px,calc((100%-var(--container-wide)-var(--page-cap-growth,0px))/2))] flex w-full max-w-page flex-col gap-6 ${capMotion}`,
};

const titleClass: Record<TitleSize, string> = {
  title: 'font-serif text-title outline-none',
  display: 'font-serif text-title outline-none desktop:text-display',
};

export function Page({
  title: titleKey,
  headingText,
  headingMark,
  documentTitle,
  headingDir,
  width = 'wide',
  titleSize = 'title',
  titleHiddenOnDesktop = false,
  focusTitle = false,
  focusRequest = 0,
  actionsBelowTitleOnPhones = false,
  status,
  back,
  action,
  menu,
  children,
}: {
  readonly title?: ParseKeys;
  readonly headingText?: string;
  readonly headingMark?: ReactNode;
  readonly documentTitle?: string;
  readonly headingDir?: 'auto';
  readonly width?: PageWidth;
  readonly titleSize?: TitleSize;
  readonly titleHiddenOnDesktop?: boolean;
  readonly focusTitle?: boolean;
  readonly focusRequest?: number;
  readonly actionsBelowTitleOnPhones?: boolean;
  readonly status?: ReactNode;
  readonly back?: ReactNode;
  readonly action?: ReactNode;
  readonly menu?: ReactNode;
  readonly children?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const routeTitle = useRouteTitle();
  const title = headingText ?? t(titleKey ?? routeTitle);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.title = `${documentTitle ?? title} · ${t('app.name')}`;
  }, [documentTitle, title, t]);

  useEffect(() => {
    if (focusTitle) {
      heading.current?.focus();
    }
  }, [focusTitle, focusRequest]);

  const headingElement = (
    <h1
      ref={heading}
      tabIndex={-1}
      dir={headingDir}
      className={`${titleClass[titleSize]} min-w-0 [overflow-wrap:anywhere] ${titleHiddenOnDesktop ? ' desktop:sr-only' : ''}`}
    >
      {headingMark === undefined ? null : (
        <span aria-hidden="true" className="me-2 inline-flex align-middle">
          {headingMark}
        </span>
      )}
      {title}
    </h1>
  );

  return (
    <article data-page-width={width} className={widthClass[width]}>
      <header
        className={`flex flex-wrap items-center justify-between gap-3 ${titleHiddenOnDesktop && action === undefined && menu === undefined ? ' desktop:sr-only' : ''}`}
      >
        <div className="flex min-w-0 grow items-center gap-3">
          {back}
          {status === undefined ? (
            headingElement
          ) : (
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
              {headingElement}
              {status}
            </div>
          )}
        </div>
        {action === undefined && menu === undefined ? null : (
          <div className={`flex flex-wrap items-center gap-2 ${actionsBelowTitleOnPhones ? ' max-tablet:w-full' : ''}`}>
            {action}
            {menu}
          </div>
        )}
      </header>
      {children}
    </article>
  );
}

export function PlaceholderPage(): ReactElement {
  const { t } = useTranslation();
  return (
    <Page width="reading">
      <p className="text-text-muted">{t('app.placeholder')}</p>
    </Page>
  );
}
