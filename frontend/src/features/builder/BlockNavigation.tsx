import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { textButtonClass } from '../../components/ui/Form.tsx';
import type { Block } from './blocks.ts';
import { focusId } from './fields.tsx';

export function BlockNavigation({
  blocks,
  prefix,
}: {
  readonly blocks: readonly Block[];
  readonly prefix: string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('builder.navigation')} className="flex min-w-0 flex-col gap-2">
      <h2 className="font-serif text-strong">{t('builder.blocksCount', { count: blocks.length })}</h2>
      <ol className="flex flex-col gap-1">
        {blocks.map((block, index) => (
          <li key={block.id}>
            <button
              type="button"
              className={`${textButtonClass} w-full text-left`}
              onClick={() => {
                const heading = document.getElementById(focusId(prefix, block.id, 'heading'));
                heading?.scrollIntoView({ block: 'nearest' });
                heading?.focus();
              }}
            >
              {t('builder.blockHeading', { position: index + 1, type: t(`builder.types.${block.type}`) })}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
