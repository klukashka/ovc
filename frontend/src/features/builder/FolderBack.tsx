import { type UseQueryResult, useQuery } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { BackButton } from '../../components/ui/BackButton.tsx';
import { useApiClient } from '../../lib/api/client.ts';
import { type LibraryFolder, fetchFolders, libraryFoldersKey } from '../library/api.ts';
import { folderAddress } from '../library/LibraryTable.tsx';

export function useLibraryFolders(enabled: boolean): UseQueryResult<readonly LibraryFolder[]> {
  const client = useApiClient();
  return useQuery({
    queryKey: libraryFoldersKey,
    queryFn: ({ signal }) => fetchFolders(client, signal),
    retry: false,
    enabled,
  });
}

const isolate = (text: string): string => `\u2068${text}\u2069`;

export function FolderBack({ folderId }: { readonly folderId: string | null }): ReactElement {
  const { t } = useTranslation();
  const folders = useLibraryFolders(folderId !== null);
  const folder = folderId === null ? undefined : (folders.data ?? []).find((entry) => entry.id === folderId);
  const label =
    folderId === null
      ? t('builder.back')
      : folder === undefined
        ? t('builder.backToFolder')
        : t('builder.backToNamedFolder', { name: isolate(folder.name) });
  return <BackButton to={folderAddress(folderId)} label={label} />;
}
