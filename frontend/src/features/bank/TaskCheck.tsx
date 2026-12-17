import { type ReactElement, type ReactNode, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ActionButton, fieldClass, primaryButtonClass } from '../../components/ui/Form.tsx';
import { CheckIcon, CrossIcon } from '../../components/ui/icons.tsx';
import { useApiClient } from '../../lib/api/client.ts';
import { StructuredAnswer } from '../assignment/StructuredAnswer.tsx';
import type { StudentBlock } from '../assignment/studentView.ts';
import { cutToCodePoints } from '../builder/blocks.ts';
import { type CheckResult, asBankRefusal, checkAnswer } from './api.ts';
import { bankRefusalText, isGone } from './refusals.ts';

const answerLimit = 500;

export type CheckedBlock = Extract<
  StudentBlock,
  {
    readonly type:
      'matching' | 'ordering' | 'cloze' | 'table' | 'single_choice' | 'multiple_choice' | 'short_text' | 'short_number';
  }
>;

export function isCheckedBlock(block: StudentBlock): block is CheckedBlock {
  return (
    block.type === 'single_choice' ||
    block.type === 'multiple_choice' ||
    'structure' in block ||
    block.type === 'short_text' ||
    block.type === 'short_number'
  );
}

function ResultWord({ result }: { readonly result: CheckResult | null }): ReactElement | null {
  const { t } = useTranslation();
  if (result === null) {
    return null;
  }
  return (
    <span
      className={`inline-flex items-center gap-2 text-strong ${result === 'correct' ? 'text-success' : 'text-danger'}`}
    >
      <span aria-hidden="true" className="rounded-full border border-current">
        {result === 'correct' ? <CheckIcon /> : <CrossIcon />}
      </span>
      {t(result === 'correct' ? 'bank.correct' : 'bank.incorrect')}
    </span>
  );
}

function ChoiceAnswer({
  block,
  name,
  chosen,
  onChange,
}: {
  readonly block: Extract<CheckedBlock, { readonly type: 'single_choice' | 'multiple_choice' }>;
  readonly name: string;
  readonly chosen: readonly string[];
  readonly onChange: (optionIds: readonly string[]) => void;
}): ReactElement {
  const single = block.type === 'single_choice';
  return (
    <div className="bank-field flex flex-col gap-1">
      {block.options.map((option) => (
        <label key={option.id} className="flex min-h-11 items-center gap-3">
          <input
            type={single ? 'radio' : 'checkbox'}
            name={name}
            value={option.id}
            checked={chosen.includes(option.id)}
            onChange={(event) => {
              const checked = event.currentTarget.checked;
              onChange(
                single
                  ? [option.id]
                  : checked
                    ? [...chosen.filter((id) => id !== option.id), option.id]
                    : chosen.filter((id) => id !== option.id),
              );
            }}
            className="size-5 shrink-0"
          />
          <span dir="auto" className="break-words">
            {option.text}
          </span>
        </label>
      ))}
    </div>
  );
}

export function TaskCheck({
  actions,
  taskId,
  block,
  question,
  task,
  onGone,
}: {
  readonly actions: ReactNode;
  readonly taskId: string;
  readonly block: CheckedBlock;
  readonly question: number;
  readonly task: number;
  readonly onGone: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const fieldId = useId();
  const problemId = useId();
  const [optionIds, setOptionIds] = useState<readonly string[]>([]);
  const [parts, setParts] = useState<readonly string[]>([]);
  const [text, setText] = useState('');
  const [result, setResult] = useState<CheckResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const checkButton = useRef<HTMLButtonElement>(null);
  const answerVersion = useRef(0);
  const choice = block.type === 'single_choice' || block.type === 'multiple_choice';

  function changed(): void {
    answerVersion.current += 1;
    setResult(null);
    setProblem(null);
  }

  async function check(): Promise<void> {
    if (
      'structure' in block ? !parts.some((v) => v.trim() !== '') : choice ? optionIds.length === 0 : text.trim() === ''
    ) {
      setResult(null);
      setProblem(t(choice ? 'bank.optionMissing' : 'bank.answerMissing'));
      return;
    }
    setBusy(true);
    setProblem(null);
    const checkedVersion = answerVersion.current;
    try {
      const answered = await checkAnswer(
        client,
        taskId,
        block.id,
        'structure' in block ? { parts } : choice ? { optionIds } : { text },
      );
      if (answerVersion.current === checkedVersion) {
        setResult(answered);
      }
    } catch (thrown: unknown) {
      const refusal = asBankRefusal(thrown);
      if (isGone(refusal)) {
        onGone();
        return;
      }
      if (answerVersion.current !== checkedVersion) {
        return;
      }
      setResult(null);
      setProblem(bankRefusalText(t, refusal));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bank-check">
      {'structure' in block ? (
        <StructuredAnswer
          view={block.structure}
          kind={block.type}
          value={parts}
          disabled={busy}
          onChange={(next) => {
            changed();
            setParts(next);
          }}
        />
      ) : block.type === 'single_choice' || block.type === 'multiple_choice' ? (
        <ChoiceAnswer
          block={block}
          name={`${fieldId}-answer`}
          chosen={optionIds}
          onChange={(next) => {
            setOptionIds(next);
            changed();
          }}
        />
      ) : (
        <div className="bank-field flex flex-col gap-1">
          <label htmlFor={fieldId}>{t('bank.answer')}</label>
          <input
            id={fieldId}
            type="text"
            inputMode={block.type === 'short_number' ? 'decimal' : 'text'}
            value={text}
            dir="auto"
            onChange={(event) => {
              setText(cutToCodePoints(event.target.value, answerLimit));
              changed();
            }}
            className={fieldClass}
          />
        </div>
      )}
      <div className="bank-verify flex flex-wrap items-center gap-3">
        <ActionButton
          busy={busy}
          ref={checkButton}
          label={t('bank.checkLabel', { question, task })}
          {...(problem === null ? {} : { describedBy: problemId })}
          onClick={() => {
            checkButton.current?.focus({ preventScroll: true });
            void check();
          }}
          className={`${primaryButtonClass} gap-2`}
        >
          <CheckIcon size={20} />
          {t('bank.check')}
        </ActionButton>
        <span role="status" className="inline-flex min-h-11 items-center">
          <ResultWord result={result} />
        </span>
      </div>
      {actions}
      {problem === null ? null : (
        <p id={problemId} role="alert" className="text-small text-danger">
          {problem}
        </p>
      )}
    </div>
  );
}
