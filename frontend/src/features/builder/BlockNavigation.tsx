import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { linkClass } from '../../components/ui/Form.tsx';
import { dropPlaceholderClass, liftedItemClass, useReorderDrag } from '../../components/ui/reorderDrag.ts';
import type { Block } from './blocks.ts';
import { focusId } from './fields.tsx';

export function BlockNavigation({
  blocks,
  prefix,
  onMove,
}: {
  readonly blocks: readonly Block[];
  readonly prefix: string;
  readonly onMove: (from: number, to: number) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { listRef, placeholderRef, startDrag } = useReorderDrag({
    enabled: blocks.length > 1,
    itemKeys: blocks.map((block) => block.id),
    onMove,
  });
  return (
    <nav aria-label={t('builder.navigation')} className="flex min-w-0 flex-col gap-2">
      <h2 className="font-serif text-strong">{t('builder.blocksCount', { count: blocks.length })}</h2>
      <div className="relative">
        <div role="list" ref={listRef} className="flex flex-col gap-1">
          {blocks.map((block, index) => (
            <div role="listitem" key={block.id} data-reorder-item="" className={`flex items-center ${liftedItemClass}`}>
              {blocks.length > 1 ? (
                <span
                  aria-hidden="true"
                  title={t('builder.drag')}
                  className="inline-flex size-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-icon select-none hover:bg-hover active:cursor-grabbing"
                  onPointerDown={(event) => {
                    startDrag(event, index);
                  }}
                >
                  ⠿
                </span>
              ) : null}
              <button
                type="button"
                className={`${linkClass} w-full text-left text-small`}
                onClick={() => {
                  const heading = document.getElementById(focusId(prefix, block.id, 'heading'));
                  heading?.scrollIntoView({ block: 'nearest' });
                  heading?.focus();
                }}
              >
                {t('builder.blockHeading', { position: index + 1, type: t(`builder.types.${block.type}`) })}
              </button>
            </div>
          ))}
        </div>
        <div aria-hidden="true" ref={placeholderRef} hidden className={dropPlaceholderClass} />
      </div>
    </nav>
  );
}
