import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { RouteTabs } from '../../components/ui/Tabs.tsx';

export type LibraryView = 'all' | 'templates' | 'files' | 'boards';
type LibraryTab = LibraryView | 'bank';

const views: readonly LibraryView[] = ['all', 'templates', 'files', 'boards'];

export function libraryView(params: URLSearchParams): LibraryView {
  const value = params.get('view');
  return views.find((view) => view === value) ?? 'all';
}

export function libraryAddress(view: LibraryView, folder: string | null = null, search: string | null = null): string {
  const params = new URLSearchParams();
  if (view !== 'all') params.set('view', view);
  if (folder !== null) params.set('folder', folder);
  if (search !== null) params.set('q', search);
  const query = params.toString();
  return query === '' ? '/homework/library' : `/homework/library?${query}`;
}

export function LibraryTabs({
  current,
  folder = null,
  search = null,
}: {
  readonly current: LibraryTab;
  readonly folder?: string | null;
  readonly search?: string | null;
}): ReactElement {
  const { t } = useTranslation();
  const labels: Readonly<Record<LibraryTab, string>> = {
    all: t('library.allTab'),
    templates: t('library.templatesTab'),
    files: t('library.filesTab'),
    boards: t('library.boardsTab'),
    bank: t('library.bankTab'),
  };
  const tabs = [
    ...views.map((view) => ({ key: view, to: libraryAddress(view, folder, search), label: labels[view] })),
    { key: 'bank' as const, to: '/bank', label: labels.bank },
  ];
  return <RouteTabs label={t('library.navigation')} tabs={tabs} current={current} />;
}
