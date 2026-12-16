import { Fragment, type ReactElement, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { fieldClass, quietButtonClass, selectClass, SelectChevron } from '../../components/ui/Form.tsx';
import { validMeasurement } from '../../lib/measurement.ts';
import type { components } from '../../lib/api/schema.ts';

const maxCodePoints = 500;

export function exceedsStructuredLimit(text: string): boolean {
  return text.length > 2 * maxCodePoints || Array.from(text).length > maxCodePoints;
}

export function StructuredTextField({
  label,
  placeholder,
  value,
  onChange,
  invalid = false,
  readOnly = false,
  revision = 0,
}: {
  readonly label: string;
  readonly placeholder?: string;
  readonly value: string;
  readonly onChange: (text: string) => void;
  readonly invalid?: boolean;
  readonly readOnly?: boolean;
  readonly revision?: number;
}): ReactElement {
  const { t } = useTranslation();
  const errorId = useId();
  const [edit, setEdit] = useState<{ value: string; revision: number; draft: string | null } | null>(null);
  if (edit && (edit.value !== value || edit.revision !== revision || readOnly)) setEdit(null);
  const tooLong = edit?.draft === null;
  function commit(next: string): void {
    if (readOnly) return;
    if (exceedsStructuredLimit(next)) {
      setEdit({ value, revision, draft: null });
      return;
    }
    setEdit(null);
    if (next !== value) onChange(next);
  }
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-1">
      <input
        className={fieldClass + ' min-w-0'}
        aria-label={label}
        aria-invalid={tooLong || invalid ? true : undefined}
        aria-describedby={tooLong ? errorId : undefined}
        placeholder={placeholder}
        dir="auto"
        readOnly={readOnly}
        value={edit?.draft ?? value}
        onCompositionStart={() => {
          if (!readOnly) setEdit({ value, revision, draft: value });
        }}
        onCompositionEnd={(event) => {
          if (typeof edit?.draft === 'string') commit(event.currentTarget.value);
        }}
        onChange={(event) => {
          const next = event.currentTarget.value;
          if (edit && edit.draft !== null) setEdit({ ...edit, draft: next });
          else commit(next);
        }}
      />
      {tooLong ? (
        <span className="text-danger" role="alert" id={errorId}>
          {t('fieldErrors.too_long')}
        </span>
      ) : null}
    </span>
  );
}

type View = components['schemas']['StructuredView'];
type Kind = 'matching' | 'ordering' | 'cloze' | 'table';
export function StructuredAnswer(props: Parameters<typeof AnswerFields>[0]): ReactElement {
  return <AnswerFields key={JSON.stringify(props.view.choices)} {...props} />;
}
function AnswerFields({
  kind,
  view,
  value,
  disabled,
  onChange,
}: {
  readonly kind: Kind;
  readonly view: View;
  readonly value: readonly string[];
  readonly disabled: boolean;
  readonly onChange: (parts: string[]) => void;
}): ReactElement {
  const { t } = useTranslation();
  const firstStep = useRef<HTMLButtonElement>(null);
  const drag = useRef<number | null>(null);
  const [initial] = useState(() => {
    const a = [...view.choices];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const item = a[i];
      const other = a[j];
      if (item !== undefined && other !== undefined) {
        a[i] = other;
        a[j] = item;
      }
    }
    return a;
  });
  const count = kind === 'cloze' ? view.labels.length - 1 : kind === 'table' ? view.holes.length : view.choices.length;
  function put(i: number, text: string): void {
    const next = Array.from({ length: count }, (_, j) => value[j] ?? '');
    if (kind === 'matching' && text !== '') {
      const prev = next.indexOf(text);
      if (prev >= 0) next[prev] = next[i] ?? '';
    }
    next[i] = text;
    onChange(next);
  }
  const measurement = kind === 'cloze' && view.decimal_pair === true;
  function input(i: number): ReactElement {
    if (kind === 'cloze' && view.digit_max !== undefined)
      return (
        <span className="relative min-w-0">
          <select
            className={selectClass}
            aria-label={t('structured.answer') + ' ' + String(i + 1)}
            disabled={disabled}
            value={value[i] ?? ''}
            onChange={(e) => {
              put(i, e.currentTarget.value);
            }}
          >
            <option value="">{t('structured.choose')}</option>
            {Array.from({ length: view.digit_max }, (_, j) => (
              <option key={j} value={j + 1}>
                {j + 1}
              </option>
            ))}
          </select>
          <SelectChevron />
        </span>
      );
    return (
      <StructuredTextField
        label={
          measurement
            ? t(i === 0 ? 'structured.reading' : 'structured.uncertainty')
            : t('structured.answer') + ' ' + String(i + 1)
        }
        invalid={measurement && !disabled && (value[i] ?? '') !== '' && !validMeasurement(value[i] ?? '', i)}
        readOnly={disabled}
        value={value[i] ?? ''}
        onChange={(next) => {
          put(i, next);
        }}
      />
    );
  }
  if (kind === 'matching' && disabled && value.length === 0)
    return (
      <div className="grid min-w-0 grid-cols-2 gap-3">
        {[view.labels, initial].map((items, i) => (
          <ul className="flex min-w-0 flex-col gap-1" key={i}>
            {items.map((item, j) => (
              <li key={j} dir="auto" className="break-words">
                {item}
              </li>
            ))}
          </ul>
        ))}
      </div>
    );
  if (kind === 'matching')
    return (
      <div className="flex flex-col gap-2">
        {disabled ? null : <p className="text-small text-text-muted">{t('structured.match')}</p>}
        {view.labels.map((label, i) => (
          <label key={i} className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1 basis-36 break-words" dir="auto">
              {label}
            </span>
            <span className="relative min-w-0 flex-1 basis-36">
              <select
                className={selectClass}
                disabled={disabled}
                value={value[i] ?? ''}
                onChange={(e) => {
                  put(i, e.currentTarget.value);
                }}
              >
                <option value="">{t('structured.choose')}</option>
                {initial.map((option, j) => (
                  <option value={option} key={j}>
                    {option}
                  </option>
                ))}
              </select>
              <SelectChevron />
            </span>
          </label>
        ))}
      </div>
    );
  if (kind === 'ordering') {
    const missing = initial.filter((item) => !value.includes(item));
    const vacant = value.flatMap((item, i) => (item === '' ? [i] : []));
    const order =
      value.length === 0
        ? initial
        : disabled
          ? value
          : value.map((item, i) => (item === '' ? (missing[vacant.indexOf(i)] ?? '') : item));
    if (disabled && value.length === 0)
      return (
        <ul>
          {order.map((v, i) => (
            <li key={i} dir="auto" className="break-words">
              {v}
            </li>
          ))}
        </ul>
      );
    function shift(i: number, j: number): void {
      if (i === j || disabled) return;
      const next = [...order];
      const item = next.splice(i, 1)[0];
      if (item !== undefined) {
        next.splice(j, 0, item);
        onChange(next);
      }
    }
    return (
      <div className="flex flex-col gap-2">
        {disabled ? null : <p className="text-small text-text-muted">{t('structured.order')}</p>}
        {order.map((v, i) => (
          <div key={i} className="flex items-center gap-1 rounded-md border border-border p-1">
            <button
              type="button"
              disabled={disabled}
              className="flex min-w-0 flex-1 cursor-grab items-center text-start disabled:cursor-default"
              onClick={(e) => {
                e.currentTarget.nextElementSibling?.querySelector('button')?.focus();
              }}
              onDragOver={(e) => {
                e.preventDefault();
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (drag.current !== null) shift(drag.current, i);
                drag.current = null;
              }}
              draggable={!disabled}
              onDragStart={(e) => {
                drag.current = i;
                e.dataTransfer.setData('text/plain', String(i));
              }}
              onDragEnd={() => {
                drag.current = null;
              }}
            >
              <span className="inline-flex size-11 shrink-0 items-center justify-center">
                {disabled ? '' : '⠿ '}
                {i + 1}
              </span>
              <span dir="auto" className="min-w-0 flex-1 break-words">
                {v}
              </span>
            </button>
            <div className="flex gap-1">
              {disabled
                ? null
                : [-1, 1].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={quietButtonClass}
                      ref={i === 0 && n === 1 ? firstStep : undefined}
                      aria-disabled={i + n < 0 || i + n >= order.length}
                      data-hint=""
                      aria-label={t(n < 0 ? 'structured.up' : 'structured.down') + ' ' + String(i + 1)}
                      onClick={() => {
                        if (i + n >= 0 && i + n < order.length) shift(i, i + n);
                      }}
                    >
                      {n < 0 ? '↑' : '↓'}
                    </button>
                  ))}
            </div>
          </div>
        ))}
        {!disabled && missing.length > 0 ? (
          <button
            type="button"
            className={quietButtonClass + ' self-start'}
            onClick={() => {
              firstStep.current?.focus();
              onChange([...order]);
            }}
          >
            {t('structured.keep')}
          </button>
        ) : null}
      </div>
    );
  }
  if (kind === 'cloze')
    return (
      <div className="break-words whitespace-pre-wrap">
        {measurement && !disabled ? (
          <p className="text-small text-text-muted">{t('structured.measurementHint')}</p>
        ) : null}
        {view.labels.map((v, i) => (
          <Fragment key={i}>
            {v}
            {i < count ? <span className="mx-1 inline-block w-36 max-w-full py-1">{input(i)}</span> : null}
          </Fragment>
        ))}
        {measurement && !disabled && value.some((v, i) => v !== '' && !validMeasurement(v, i)) ? (
          <p className="text-danger" role="status">
            {t('structured.invalidMeasurement')}
          </p>
        ) : null}
      </div>
    );
  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <tbody>
          {Array.from({ length: view.labels.length / view.columns }, (_, i) => (
            <tr key={i}>
              {Array.from({ length: view.columns }, (_, j) => {
                const pos = i * view.columns + j;
                const index = view.holes.indexOf(pos);
                return (
                  <td key={j} className="min-w-32 border border-border p-2 break-words">
                    {index < 0 ? view.labels[pos] : input(index)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
