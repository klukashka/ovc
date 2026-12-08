import { type ComponentType, type ReactElement, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { emblemBox } from './emblemBox.ts';

interface EmblemProps {
  readonly unread: number | null;
  readonly className?: string;
}

type EmblemComponent = ComponentType<EmblemProps>;

let loadedEmblem: EmblemComponent | null = null;
let emblemLoading: Promise<EmblemComponent | null> | null = null;

function keepEmblem(emblem: EmblemComponent): EmblemComponent {
  loadedEmblem = emblem;
  return emblem;
}

function loadEmblem(): Promise<EmblemComponent | null> {
  emblemLoading ??= import('./Emblem.tsx').then(
    ({ Emblem }) => keepEmblem(Emblem),
    (error: unknown) => {
      console.error('emblem_load_failed', error instanceof Error ? error.name : typeof error);
      return null;
    },
  );
  return emblemLoading;
}

function Wordmark({ className }: { readonly className?: string | undefined }): ReactElement {
  const { t } = useTranslation();

  return (
    <span
      data-emblem-wordmark=""
      className={className}
      style={{
        display: 'inline-block',
        width: emblemBox.width,
        height: emblemBox.height,
        lineHeight: emblemBox.height,
        whiteSpace: 'nowrap',
      }}
    >
      {t('app.name')}
    </span>
  );
}

export function EmblemSlot(props: EmblemProps): ReactElement {
  const [LoadedEmblem, setLoadedEmblem] = useState<EmblemComponent | null>(() => loadedEmblem);

  useEffect(() => {
    if (LoadedEmblem !== null) {
      return undefined;
    }
    let mounted = true;
    void loadEmblem().then((emblem) => {
      if (mounted && emblem !== null) {
        setLoadedEmblem(() => emblem);
      }
    });
    return (): void => {
      mounted = false;
    };
  }, [LoadedEmblem]);

  return LoadedEmblem === null ? <Wordmark className={props.className} /> : <LoadedEmblem {...props} />;
}
