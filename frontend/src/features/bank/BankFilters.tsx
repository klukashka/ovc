import { type ReactElement, type RefObject, useId } from 'react';
import { useTranslation } from 'react-i18next';

import { SearchIcon } from '../../components/ui/icons.tsx';
import { SearchField } from '../../components/ui/SearchField.tsx';
import { blockTypes, cutToCodePoints } from '../builder/blocks.ts';
import type { BankKind, BankNode, SearchFilters } from './api.ts';
import { type PlaceField, choose } from './nodes.ts';
import { NodeSelect, usePlaceChoices } from './PlaceFields.tsx';

const queryLimit = 200;

function isBlockType(value: string | null): value is (typeof blockTypes)[number] {
  return blockTypes.some((type) => type === value);
}

export function BankFilters({
  bank,
  nodes,
  draft,
  stale,
  queryProblem,
  showButton,
  searchField,
  compact = false,
  onChange,
  onShow,
}: {
  readonly bank: BankKind;
  readonly nodes: readonly BankNode[];
  readonly draft: SearchFilters;
  readonly stale: boolean;
  readonly queryProblem: string | null;
  readonly showButton: RefObject<HTMLButtonElement | null>;
  readonly compact?: boolean;
  readonly searchField?: RefObject<HTMLInputElement | null>;
  readonly onChange: (filters: SearchFilters) => void;
  readonly onShow: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const prefix = useId();
  const choices = usePlaceChoices(nodes, draft, 'any', bank === 'shared');
  const problemId = `${prefix}-query-problem`;

  function place(field: PlaceField, value: string | null): void {
    onChange({ ...draft, ...choose(draft, field, value) });
  }

  function select(
    field: PlaceField,
    label: string,
    options: typeof choices.subjects,
    emptyLabel: string,
  ): ReactElement {
    const value =
      field === 'part' || field === 'line' ? (draft[field] === null ? null : String(draft[field])) : draft[field];
    return (
      <NodeSelect
        id={`${prefix}-${field}`}
        label={label}
        value={value}
        choices={options}
        emptyLabel={emptyLabel}
        onChange={(next) => {
          place(field, next);
        }}
      />
    );
  }

  const count = [
    draft.examId,
    draft.sectionId,
    draft.topicId,
    draft.part,
    draft.line,
    draft.blockType,
    ...(bank === 'shared' ? [draft.collection, draft.first] : []),
  ].filter((value) => value !== null).length;
  return (
    <div className={`flex flex-col gap-3 ${compact ? 'tablet:gap-1' : ''}`}>
      <form
        role="search"
        aria-label={t('bank.filters')}
        onSubmit={(event) => {
          event.preventDefault();
          onShow();
        }}
        className="flex w-full flex-nowrap items-start gap-2 tablet:max-w-[600px]"
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <SearchField
            {...(searchField === undefined ? {} : { inputRef: searchField })}
            value={draft.query}
            label={t('bank.search')}
            clearLabel={t('bank.clearSearch')}
            invalid={queryProblem !== null}
            {...(queryProblem === null ? {} : { describedBy: problemId })}
            onValueChange={(value) => {
              onChange({ ...draft, query: cutToCodePoints(value, queryLimit) });
            }}
          />
          {queryProblem === null ? null : (
            <p id={problemId} className="text-small text-danger">
              {queryProblem}
            </p>
          )}
        </div>
        <button
          ref={showButton}
          type="submit"
          onClick={(event) => {
            if (event.detail > 0) event.currentTarget.focus({ preventScroll: true });
          }}
          aria-label={t('bank.show')}
          data-hint=""
          className={`inline-flex size-11 shrink-0 items-center justify-center rounded-md ${stale ? 'bg-accent text-on-accent hover:bg-accent-hover' : 'border border-border-strong text-text hover:bg-hover active:bg-border'}`}
        >
          <SearchIcon size={20} />
        </button>
      </form>
      <div className={`flex flex-col gap-3 ${compact ? 'relative tablet:gap-1' : ''}`}>
        <div
          className={`grid grid-cols-1 items-end gap-x-3 gap-y-2 ${compact ? 'tablet:grid-cols-2 tablet:*:gap-0 desktop:pointer-fine:[&_select]:h-10' : 'tablet:grid-cols-[repeat(auto-fit,minmax(192px,1fr))]'}`}
        >
          {select('subjectId', t('bank.subject'), choices.subjects, t('bank.anySubject'))}
        </div>
        <details open={compact || undefined}>
          <summary
            className={`w-fit cursor-pointer rounded-action px-3 py-3 text-button hover:bg-hover ${compact ? 'tablet:absolute tablet:end-0 tablet:top-2' : ''}`}
          >
            {t('bank.filters')}
            {count === 0 ? '' : ' · ' + String(count)}
          </summary>
          <div
            className={`grid grid-cols-1 items-end gap-x-3 gap-y-2 tablet:grid-cols-[repeat(auto-fit,minmax(192px,1fr))] ${compact ? 'tablet:gap-y-1 tablet:*:gap-0 desktop:pointer-fine:[&_select]:h-10' : ''}`}
          >
            {select('examId', t('bank.exam'), choices.exams, t('bank.anyExam'))}
            {draft.examId === null ? null : (
              <>
                {select('part', t('bank.part'), choices.parts, t('bank.anyPart'))}
                {select('line', t('bank.line'), choices.lines, t('bank.anyLine'))}
              </>
            )}
            {select('sectionId', t('bank.section'), choices.sections, t('bank.anySection'))}
            {select('topicId', t('bank.topic'), choices.topics, t('bank.anyTopic'))}
            {bank === 'shared' ? (
              <>
                <NodeSelect
                  id={`${prefix}-collection`}
                  label={t('bank.collection')}
                  value={draft.collection}
                  choices={(['fipi', 'ovc', 'pending'] as const).map((value) => ({ value, label: t(`bank.${value}`) }))}
                  emptyLabel={t('bank.anyCollection')}
                  onChange={(value) => {
                    onChange({
                      ...draft,
                      collection: value === 'fipi' || value === 'ovc' || value === 'pending' ? value : null,
                    });
                  }}
                />
                <NodeSelect
                  id={`${prefix}-first`}
                  label={t('bank.sort')}
                  value={draft.first}
                  choices={(['fipi', 'ovc'] as const).map((value) => ({ value, label: t(`bank.first_${value}`) }))}
                  emptyLabel={t('bank.defaultOrder')}
                  onChange={(value) => {
                    onChange({ ...draft, first: value === 'fipi' || value === 'ovc' ? value : null });
                  }}
                />
              </>
            ) : null}
            <NodeSelect
              id={`${prefix}-type`}
              label={t('bank.blockType')}
              value={draft.blockType}
              choices={blockTypes.map((type) => ({ value: type, label: t(`bank.types.${type}`) }))}
              emptyLabel={t('bank.anyType')}
              onChange={(next) => {
                onChange({ ...draft, blockType: isBlockType(next) ? next : null });
              }}
            />
          </div>
        </details>
      </div>
    </div>
  );
}
