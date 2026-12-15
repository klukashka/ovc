import { type ReactElement, useEffect, useRef } from 'react';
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
  const releaseSpace = useRef<(() => void) | null>(null);
  useEffect(
    () => (): void => {
      releaseSpace.current?.();
    },
    [],
  );

  function showCard(blockId: string): void {
    const heading = document.getElementById(focusId(prefix, blockId, 'heading'));
    const card = heading?.closest('section');
    const editor = card?.closest<HTMLElement>('[data-block-editor]');
    if (!heading || !card || !editor) return;

    releaseSpace.current?.();
    const viewport = document.documentElement;
    const end = viewport.scrollHeight - viewport.clientHeight;
    const extra = Math.ceil(card.getBoundingClientRect().top + window.scrollY - end);
    if (extra > 0) {
      editor.style.paddingBottom = `${String(extra)}px`;
      const release = (): void => {
        window.removeEventListener('scroll', onScroll);
        editor.style.removeProperty('padding-bottom');
        releaseSpace.current = null;
      };
      function onScroll(): void {
        if (window.scrollY <= end) release();
      }
      releaseSpace.current = release;
      window.addEventListener('scroll', onScroll, { passive: true });
    }
    heading.focus({ preventScroll: true });
    card.scrollIntoView({ block: 'start', inline: 'nearest' });
  }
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
                  data-hint={t('builder.drag')}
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
                  showCard(block.id);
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
