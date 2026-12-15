import { useQuery } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { type ReactElement, type RefObject, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { actionClass } from '../../components/ui/Actions.tsx';
import { ModalDialog } from '../../components/ui/Dialog.tsx';
import {
  ActionButton,
  FormActions,
  FormAlert,
  primaryButtonClass,
  quietButtonClass,
} from '../../components/ui/Form.tsx';
import { ErrorSummary, type SummaryProblem } from '../../components/ui/FormProblems.tsx';
import { DistributeIcon, RefreshIcon } from '../../components/ui/icons.tsx';
import { useApiClient } from '../../lib/api/client.ts';
import { builderAddress } from '../homework/api.ts';
import {
  type BankNode,
  type BankRefusal,
  type BasketEntry,
  type BuildRequest,
  type DrawRow,
  type StructureLine,
  asBankRefusal,
  bankNodesKey,
  buildVariant,
  fetchNodes,
} from './api.ts';
import { useBasketActions } from './basket.ts';
import { emptyPlace, examChoices, subjectChoices } from './nodes.ts';
import { NodeSelect, useExamStructure } from './PlaceFields.tsx';
import { bankRefusalText } from './refusals.ts';
import {
  type Counts,
  boundedCount,
  countTotal,
  onePerRow,
  rowMax,
  rowProblem,
  totalProblem,
  withCount,
} from './variant.ts';

export type VariantMode = 'basket' | 'draw' | 'full';

const stepperFieldClass =
  'min-h-11 w-16 rounded-md border border-border-strong bg-field px-2 text-center text-body-phone text-text aria-invalid:border-danger tablet:text-body';

const modes: readonly VariantMode[] = ['basket', 'draw', 'full'];

export interface VariantCreated {
  readonly variantTasks: number;
}

interface DrawChoice {
  readonly key: string;
  readonly group: string;
  readonly groupLabel: string;
  readonly label: string;
  readonly detail: string;
  readonly available: number | null;
  readonly row: (count: number) => DrawRow;
}

interface Scope {
  readonly subjectId: string | null;
  readonly examId: string | null;
}

function lineChoicesOf(t: TFunction, scope: Scope, lines: readonly StructureLine[]): readonly DrawChoice[] {
  return lines.map((line) => ({
    key: `line-${String(line.part)}-${String(line.line)}`,
    group: `part-${String(line.part)}`,
    groupLabel: t('bank.partNumber', { number: line.part }),
    label: t('bank.lineNumber', { number: line.line }),
    detail: line.topics.map((topic) => topic.name).join(', '),
    available: line.available,
    row: (count) => ({ exam_id: scope.examId ?? '', subject_id: scope.subjectId ?? '', line: line.line, count }),
  }));
}

function topicChoicesOf(nodes: readonly BankNode[], subjectId: string | null): readonly DrawChoice[] {
  if (subjectId === null) {
    return [];
  }
  const sections = nodes.filter((node) => node.kind === 'section' && !node.retired && node.parent_id === subjectId);
  return sections.flatMap((section) =>
    nodes
      .filter((node) => node.kind === 'topic' && !node.retired && node.parent_id === section.id)
      .map((topic) => ({
        key: `topic-${topic.id}`,
        group: `section-${section.id}`,
        groupLabel: section.name,
        label: topic.name,
        detail: '',
        available: null,
        row: (count: number): DrawRow => ({ topic_id: topic.id, count }),
      })),
  );
}

function grouped(choices: readonly DrawChoice[]): readonly (readonly DrawChoice[])[] {
  const groups = new Map<string, DrawChoice[]>();
  for (const choice of choices) {
    const group = groups.get(choice.group);
    if (group === undefined) {
      groups.set(choice.group, [choice]);
    } else {
      group.push(choice);
    }
  }
  return [...groups.values()];
}

function Stepper({
  id,
  label,
  value,
  problemId,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly problemId: string | null;
  readonly onChange: (value: number) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-1">
      <ActionButton
        hint
        busy={false}
        unavailable={value <= 0}
        label={t('bank.variant.decrease', { row: label })}
        onClick={() => {
          onChange(value - 1);
        }}
        className={quietButtonClass}
      >
        −
      </ActionButton>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={0}
        max={rowMax}
        value={value}
        aria-label={t('bank.variant.count', { row: label })}
        aria-invalid={problemId === null ? undefined : true}
        aria-describedby={problemId ?? undefined}
        onChange={(event) => {
          onChange(boundedCount(Number(event.target.value)));
        }}
        className={stepperFieldClass}
      />
      <ActionButton
        hint
        busy={false}
        unavailable={value >= rowMax}
        label={t('bank.variant.increase', { row: label })}
        onClick={() => {
          onChange(value + 1);
        }}
        className={quietButtonClass}
      >
        +
      </ActionButton>
    </div>
  );
}

function rowErrors(rows: Map<string, string>, key: string, message: string): void {
  if (!rows.has(key)) {
    rows.set(key, message);
  }
}

interface Attempt {
  readonly number: number;
  readonly rowErrors: ReadonlyMap<string, string>;
  readonly totalError: string | null;
}

const noAttempt: Attempt = { number: 0, rowErrors: new Map<string, string>(), totalError: null };

function DialogBody({
  entries,
  headingId,
  firstMode,
  busy,
  onBusy,
  onCancel,
  onBuilt,
}: {
  readonly entries: readonly BasketEntry[];
  readonly headingId: string;
  readonly firstMode: RefObject<HTMLInputElement | null>;
  readonly busy: boolean;
  readonly onBusy: (busy: boolean) => void;
  readonly onCancel: () => void;
  readonly onBuilt: (templateId: string, tasks: number) => void;
}): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const basketActions = useBasketActions();
  const prefix = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [mode, setMode] = useState<VariantMode>('basket');
  const [scope, setScope] = useState<Scope>({ subjectId: null, examId: null });
  const [counts, setCounts] = useState<Counts>(new Map<string, number>());
  const [attempt, setAttempt] = useState<Attempt>(noAttempt);
  const [alert, setAlert] = useState<{ readonly text: string; readonly changed: boolean } | null>(null);
  const nodes = useQuery({
    queryKey: bankNodesKey,
    queryFn: ({ signal }) => fetchNodes(client, signal),
    retry: false,
  });
  const nodeList = nodes.data ?? [];
  const structure = useExamStructure({ ...emptyPlace, subjectId: scope.subjectId, examId: scope.examId });
  const drawChoices =
    scope.examId === null ? topicChoicesOf(nodeList, scope.subjectId) : lineChoicesOf(t, scope, structure);
  const countOf = (key: string): number => counts.get(key) ?? 0;
  const total =
    mode === 'basket'
      ? entries.length
      : mode === 'draw'
        ? countTotal(counts)
        : structure.reduce((sum, line) => sum + line.count, 0);
  const totalErrorId = `${prefix}-total-error`;

  function rowFieldId(key: string): string {
    return `${prefix}-${key}`;
  }

  function changeScope(next: Scope): void {
    setScope(next);
    setCounts(new Map<string, number>());
    setAttempt(noAttempt);
  }

  function totalText(problem: 'empty' | 'aboveLimit'): string {
    return problem === 'empty' ? t('bank.variant.empty') : t('bank.variant.aboveLimit');
  }

  function clientProblems(): { readonly rows: Map<string, string>; readonly total: string | null } {
    const rows = new Map<string, string>();
    if (mode === 'draw') {
      for (const choice of drawChoices) {
        if (rowProblem(countOf(choice.key), choice.available) !== null) {
          rowErrors(rows, choice.key, t('bank.variant.aboveAvailable', { count: choice.available ?? 0 }));
        }
      }
    }
    if (mode === 'full' && (scope.examId === null || scope.subjectId === null)) {
      return { rows, total: t('bank.variant.chooseExam') };
    }
    const found = totalProblem(total);
    return { rows, total: found === null ? null : totalText(found) };
  }

  function request(sent: readonly DrawChoice[]): BuildRequest {
    switch (mode) {
      case 'basket':
        return { mode: 'basket', entryIds: entries.map((entry) => entry.id) };
      case 'draw':
        return { mode: 'draw', rows: sent.map((choice) => choice.row(countOf(choice.key))) };
      case 'full':
        return { mode: 'full', examId: scope.examId ?? '', subjectId: scope.subjectId ?? '' };
    }
  }

  function serverProblems(refusal: BankRefusal, sent: readonly DrawChoice[]): Attempt | null {
    if (refusal.error.status !== 422) {
      return null;
    }
    const rows = new Map<string, string>();
    sent.forEach((choice, index) => {
      const code = refusal.error.fieldCode(`rows[${String(index)}].count`);
      if (code !== undefined) {
        rowErrors(rows, choice.key, t('bank.variant.notEnough'));
      }
    });
    const fullShort = structure.some(
      (_, index) => refusal.error.fieldCode(`lines[${String(index)}].count`) !== undefined,
    );
    const totalError =
      refusal.error.fieldCode('body') === 'too_many'
        ? t('bank.variant.aboveLimit')
        : fullShort
          ? t('bank.variant.notEnough')
          : refusal.error.fieldCode('entry_ids') === 'required'
            ? t('bank.variant.empty')
            : null;
    if (rows.size === 0 && totalError === null) {
      return null;
    }
    return { number: attempt.number + 1, rowErrors: rows, totalError };
  }

  async function submit(): Promise<void> {
    setAlert(null);
    const found = clientProblems();
    if (found.rows.size > 0 || found.total !== null) {
      setAttempt({ number: attempt.number + 1, rowErrors: found.rows, totalError: found.total });
      return;
    }
    setAttempt({ ...noAttempt, number: attempt.number });
    const sent = mode === 'draw' ? drawChoices.filter((choice) => countOf(choice.key) > 0) : [];
    onBusy(true);
    try {
      const built = await buildVariant(client, request(sent), crypto.randomUUID());
      onBuilt(built.id, Math.max(0, total - built.dropped));
    } catch (thrown: unknown) {
      const refusal = asBankRefusal(thrown);
      const problems = serverProblems(refusal, sent);
      if (problems !== null) {
        setAttempt(problems);
      } else if (refusal.error.status === 409) {
        setAlert({ text: t('bank.variant.changed'), changed: true });
      } else {
        setAlert({ text: bankRefusalText(t, refusal), changed: false });
      }
    } finally {
      onBusy(false);
    }
  }

  const summary: SummaryProblem[] = [
    ...[...attempt.rowErrors.entries()].map(([key, message]) => ({
      key: rowFieldId(key),
      message: `${drawChoices.find((choice) => choice.key === key)?.label ?? ''}: ${message}`,
      target: (): HTMLElement | null => document.getElementById(rowFieldId(key)),
    })),
    ...(attempt.totalError === null
      ? []
      : [
          {
            key: `${prefix}-create`,
            message: attempt.totalError,
            target: (): HTMLElement | null => document.getElementById(`${prefix}-create`),
          },
        ]),
  ];
  const subjects = subjectChoices(nodeList).map((node) => ({ value: node.id, label: node.name }));
  const exams = examChoices(nodeList, { ...emptyPlace, subjectId: scope.subjectId }).map((node) => ({
    value: node.id,
    label: node.name,
  }));

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      className="flex max-h-[calc(100dvh-6rem)] flex-col gap-4 max-tablet:max-h-none"
    >
      <h2 id={headingId} ref={heading} tabIndex={-1} className="font-serif text-title outline-none">
        {t('bank.basket.createVariant')}
      </h2>
      <ErrorSummary problems={summary} attempt={attempt.number} />
      {alert === null ? null : (
        <div className="flex flex-col items-start gap-2">
          <FormAlert>{alert.text}</FormAlert>
          {alert.changed ? (
            <ActionButton
              busy={false}
              onClick={() => {
                heading.current?.focus();
                setAlert(null);
                void basketActions.reload();
              }}
              className={actionClass}
            >
              <RefreshIcon />
              {t('bank.variant.reload')}
            </ActionButton>
          ) : null}
        </div>
      )}
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">{t('bank.variant.mode')}</legend>
        <div className="inline-flex flex-wrap gap-1 self-start rounded-md bg-hover p-1">
          {modes.map((value, index) => (
            <label
              key={value}
              className="inline-flex min-h-11 cursor-pointer items-center rounded-sm border border-transparent px-3 text-small text-text-muted has-checked:border-border-strong has-checked:bg-field has-checked:font-medium has-checked:text-text has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
            >
              <input
                ref={index === 0 ? firstMode : undefined}
                type="radio"
                name={`${prefix}-mode`}
                value={value}
                checked={mode === value}
                onChange={() => {
                  setMode(value);
                  setAttempt(noAttempt);
                }}
                className="sr-only"
              />
              {t(`bank.variant.modes.${value}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto max-tablet:overflow-visible">
        {mode === 'basket' ? (
          <p className="text-text-muted">{t('bank.variant.fromBasket', { count: entries.length })}</p>
        ) : (
          <div className="grid gap-3 tablet:grid-cols-2">
            <NodeSelect
              id={`${prefix}-subject`}
              label={t('bank.subject')}
              value={scope.subjectId}
              choices={subjects}
              emptyLabel={t('bank.editor.notChosen')}
              onChange={(subjectId) => {
                changeScope({ subjectId, examId: null });
              }}
            />
            <NodeSelect
              id={`${prefix}-exam`}
              label={t('bank.exam')}
              value={scope.examId}
              choices={exams}
              emptyLabel={mode === 'full' ? t('bank.editor.notChosen') : t('bank.noExam')}
              onChange={(examId) => {
                changeScope({ subjectId: scope.subjectId, examId });
              }}
            />
          </div>
        )}
        {mode === 'draw'
          ? grouped(drawChoices).map((group) => {
              const head = group[0];
              if (head === undefined) {
                return null;
              }
              return (
                <section key={head.group} aria-label={head.groupLabel} className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-strong">{head.groupLabel}</h3>
                    {head.available === null || group.every((choice) => countOf(choice.key) === 1) ? null : (
                      <ActionButton
                        busy={false}
                        label={t('bank.variant.onePerLineLabel', { group: head.groupLabel })}
                        onClick={() => {
                          document.getElementById(rowFieldId(head.key))?.focus();
                          setCounts(
                            onePerRow(
                              counts,
                              group.map((choice) => choice.key),
                            ),
                          );
                        }}
                        className={actionClass}
                      >
                        <DistributeIcon />
                        {t('bank.variant.onePerLineShort')}
                      </ActionButton>
                    )}
                  </div>
                  <ul className="flex flex-col divide-y divide-border">
                    {group.map((choice) => {
                      const error = attempt.rowErrors.get(choice.key);
                      const errorId = `${rowFieldId(choice.key)}-error`;
                      return (
                        <li key={choice.key} className="flex flex-wrap items-start gap-x-4 gap-y-1 py-2">
                          <div className="flex min-w-0 grow flex-col">
                            <span className="text-strong">{choice.label}</span>
                            {choice.detail === '' ? null : (
                              <span className="text-small text-text-muted">{choice.detail}</span>
                            )}
                          </div>
                          {choice.available === null ? null : (
                            <span className="self-center text-small text-text-muted">
                              {t('bank.variant.available', { count: choice.available })}
                            </span>
                          )}
                          <div className="flex flex-col items-end gap-1">
                            <Stepper
                              id={rowFieldId(choice.key)}
                              label={choice.label}
                              value={countOf(choice.key)}
                              problemId={error === undefined ? null : errorId}
                              onChange={(value) => {
                                setCounts(withCount(counts, choice.key, value));
                              }}
                            />
                            {error === undefined ? null : (
                              <p id={errorId} className="text-small text-danger">
                                {error}
                              </p>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })
          : null}
        {mode === 'full' && scope.examId !== null ? (
          <ul className="flex flex-col divide-y divide-border">
            {structure.map((line) => (
              <li key={`${String(line.part)}-${String(line.line)}`} className="flex flex-wrap gap-x-4 py-2">
                <span className="text-strong">{t('bank.lineNumber', { number: line.line })}</span>
                <span className="min-w-0 grow text-small text-text-muted">
                  {line.topics.map((topic) => topic.name).join(', ')}
                </span>
                <span className="text-small">{t('bank.variant.lineCount', { count: line.count })}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <div className="flex flex-col gap-2 border-t border-border pt-4">
        {attempt.totalError === null ? null : (
          <p id={totalErrorId} className="text-small text-danger">
            {attempt.totalError}
          </p>
        )}
        <FormActions>
          <ActionButton
            id={`${prefix}-create`}
            type="submit"
            busy={busy}
            {...(attempt.totalError === null ? {} : { describedBy: totalErrorId })}
            className={primaryButtonClass}
          >
            {t('bank.variant.create', { count: total })}
          </ActionButton>
          <ActionButton busy={false} onClick={onCancel} className={quietButtonClass}>
            {t('bank.variant.cancel')}
          </ActionButton>
        </FormActions>
      </div>
    </form>
  );
}

export function VariantDialog({
  open,
  entries,
  returnFocus,
  onClose,
}: {
  readonly open: boolean;
  readonly entries: readonly BasketEntry[];
  readonly returnFocus: RefObject<HTMLElement | null>;
  readonly onClose: () => void;
}): ReactElement {
  const headingId = useId();
  const firstMode = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  return (
    <ModalDialog
      open={open}
      busy={busy}
      wide
      labelledBy={headingId}
      returnFocus={returnFocus}
      initialFocus={firstMode}
      onClose={onClose}
    >
      {open ? (
        <DialogBody
          entries={entries}
          headingId={headingId}
          firstMode={firstMode}
          busy={busy}
          onBusy={setBusy}
          onCancel={onClose}
          onBuilt={(templateId, tasks) => {
            const state: VariantCreated = { variantTasks: tasks };
            void navigate(builderAddress(templateId), { state });
          }}
        />
      ) : null}
    </ModalDialog>
  );
}
