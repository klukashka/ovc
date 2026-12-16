import { type ReactElement, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { fieldClass, quietButtonClass, selectClass, SelectChevron } from '../../components/ui/Form.tsx';
import { validMeasurement } from '../../lib/measurement.ts';
import { exceedsStructuredLimit, StructuredTextField } from '../assignment/StructuredAnswer.tsx';
import type { Structure, StructuredType } from './blocks.ts';

export function StructuredEditor({
  kind,
  value: q,
  onChange,
  error,
  id,
  disabled = false,
}: {
  readonly kind: StructuredType;
  readonly value: Structure;
  readonly onChange: (q: Structure) => void;
  readonly error: string | undefined;
  readonly id?: string;
  readonly disabled?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const warning = useId();
  const root = useRef<HTMLFieldSetElement>(null);
  const drag = useRef<number | null>(null);
  const [revision, setRevision] = useState(0);
  const count = q.keys.length;
  const measurement = kind === 'cloze' && q.decimal_pair === true;
  const partial = q.scale.slice(1).some((score) => score > 0);
  const modeHint = measurement || q.digit_max !== undefined || count > 2 || partial;
  function shift(i: number, j: number): void {
    if (i === j || j < 0 || j >= count) return;
    const keys = [...q.keys];
    const item = keys.splice(i, 1)[0];
    if (item !== undefined) {
      keys.splice(j, 0, item);
      reshape({ keys });
    }
  }
  function fragment(i: number): ReactElement {
    if (measurement) return text('labels', i, t('builder.structured.text') + ' ' + String(i + 1));
    return (
      <div className="flex flex-wrap items-center gap-1">
        <div className="min-w-32 flex-1">{text('labels', i, t('builder.structured.text') + ' ' + String(i + 1))}</div>
        <button
          type="button"
          className={quietButtonClass}
          disabled={count >= 12}
          onClick={(event) => {
            const f = event.currentTarget.parentElement?.querySelector('input');
            if (!f || f.value !== q.labels[i]) return;
            const start = f.selectionStart ?? 0,
              end = f.selectionEnd ?? 0;
            const v = f.value,
              selected = v.slice(start, end);
            if (selected.trim() === '') {
              f.focus();
              return;
            }
            const labels = [...q.labels],
              keys = [...q.keys];
            const reuse = i === count - 1 && keys[i] === '' && labels[i + 1] === '';
            labels.splice(i, reuse ? 2 : 1, v.slice(0, start), v.slice(end));
            keys.splice(i, reuse ? 1 : 0, selected);
            reshape({ labels, keys });
            f.focus();
          }}
        >
          {t('builder.structured.gap')}
        </button>
      </div>
    );
  }
  const max = q.scale[0] ?? 0;
  function changeMode(value: string): void {
    if (value === 'measurement' && count > 2) return;
    setRevision((n) => n + 1);
    if (value === 'measurement') {
      const labels = [...q.labels];
      if (count === 1) labels.push('');
      if (!labels.some((v) => v !== '')) {
        labels[0] = t('structured.reading') + ': ';
        labels[1] = ' ' + t('structured.uncertainty') + ': ';
      }
      onChange({
        decimal_pair: true,
        labels,
        keys: [q.keys[0] ?? '', q.keys[1] ?? ''],
        scale: [max, 0, 0],
        columns: 0,
        holes: [],
      });
      return;
    }
    const next = { ...q };
    delete next.decimal_pair;
    if (value === '0' || measurement) {
      next.keys = q.keys.map(() => '');
      delete next.digit_max;
      delete next.require_complete;
    }
    if (value !== '0') next.digit_max = Number(value);
    onChange(next);
  }
  function reshape(patch: Partial<Structure>): void {
    setRevision((n) => n + 1);
    update(patch);
  }
  function update(patch: Partial<Structure>): void {
    const next = { ...q, ...patch };
    const n = next.keys.length;
    if (n !== count)
      next.scale = Array.from({ length: n + 1 }, (_, i) =>
        i === n
          ? 0
          : i === 0
            ? max
            : i < count
              ? (q.scale[i] ?? 0)
              : Math.min(q.scale[count - 1] ?? max, Math.max(0, max - i)),
      );
    onChange(next);
  }
  function text(key: 'keys' | 'labels', i: number, label: string): ReactElement {
    return (
      <StructuredTextField
        label={label}
        placeholder={label}
        revision={revision}
        readOnly={disabled}
        value={q[key][i] ?? ''}
        onChange={(next) => {
          const list = [...q[key]];
          list[i] = next;
          update({ [key]: list });
        }}
      />
    );
  }
  function mergedLabel(i: number): string {
    const restored = !measurement && q.digit_max === undefined ? (q.keys[i] ?? '') : '';
    return (q.labels[i] ?? '') + restored + (q.labels[i + 1] ?? '');
  }
  function remove(i: number): void {
    const keys = q.keys.filter((_, j) => i !== j);
    const labels = [...q.labels];
    if (kind === 'matching') labels.splice(i, 1);
    if (kind === 'cloze') {
      labels.splice(i, 2, mergedLabel(i));
    }
    reshape({ keys, labels });
    root.current?.focus();
  }
  function table(cols: number, rows: number, toggle?: number): void {
    const labels: string[] = [],
      keys: string[] = [],
      holes: number[] = [];
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < cols; j++) {
        const pos = i * q.columns + j;
        const old = j < q.columns ? q.holes.indexOf(pos) : -1;
        const v = j >= q.columns ? '' : old < 0 ? (q.labels[pos] ?? '') : (q.keys[old] ?? '');
        if (old >= 0 !== (toggle === pos && j < q.columns)) {
          holes.push(labels.length);
          keys.push(v);
          labels.push('');
        } else labels.push(v);
      }
    if (!holes.length) return;
    reshape({ labels, keys, holes, columns: cols });
  }
  const rows = q.columns === 0 ? 0 : q.labels.length / q.columns;
  const maxCount = kind === 'matching' ? 10 : 12;
  const minCount = kind === 'cloze' ? 1 : 2;
  const mergeErrors = q.keys.map((_, i) =>
    !measurement && count > minCount && kind === 'cloze' && exceedsStructuredLimit(mergedLabel(i))
      ? warning + '-merge-' + String(i)
      : undefined,
  );
  return (
    <fieldset ref={root} tabIndex={-1} id={id} disabled={disabled} className="flex min-w-0 flex-col gap-3">
      {kind === 'cloze' ? (
        <div className="flex flex-col gap-2">
          <label className="flex flex-wrap items-center gap-2">
            {t('builder.structured.digits')}
            <span className="relative min-w-0">
              <select
                className={selectClass}
                aria-describedby={modeHint ? warning : undefined}
                value={measurement ? 'measurement' : (q.digit_max ?? 0)}
                onChange={(event) => {
                  changeMode(event.currentTarget.value);
                }}
              >
                <option value={0}>{t('builder.structured.free')}</option>
                <option value="measurement" disabled={count > 2}>
                  {t('builder.structured.measurement')}
                </option>
                {Array.from({ length: 9 }, (_, i) => (
                  <option key={i} value={i + 1}>
                    1–{i + 1}
                  </option>
                ))}
              </select>
              <SelectChevron />
            </span>
          </label>
          {modeHint ? (
            <div id={warning} className="text-small text-text-muted">
              {measurement ? (
                <>
                  <p>{t('structured.measurementHint')}</p>
                  <p>{t('builder.structured.clearMeasurement')}</p>
                </>
              ) : null}
              {q.digit_max !== undefined ? <p>{t('builder.structured.clearDigits')}</p> : null}
              {count > 2 ? (
                <p>{t('builder.structured.limitMeasurement')}</p>
              ) : partial ? (
                <p>{t('builder.structured.resetScale')}</p>
              ) : null}
            </div>
          ) : null}
          {measurement && q.keys.some((v, i) => v !== '' && !validMeasurement(v, i)) ? (
            <p className="text-danger" role="alert">
              {t('structured.invalidMeasurement')}
            </p>
          ) : null}
          {q.digit_max === undefined ? null : (
            <>
              <label className="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  checked={q.require_complete ?? false}
                  onChange={(event) => {
                    update({ require_complete: event.currentTarget.checked });
                  }}
                />
                {t('builder.structured.complete')}
              </label>
              {q.keys.some((key) => key !== '' && (!/^[1-9]$/.test(key) || Number(key) > (q.digit_max ?? 9))) ? (
                <p className="text-danger" role="alert">
                  {t('builder.structured.invalidDigit')}
                </p>
              ) : null}
            </>
          )}
        </div>
      ) : null}
      {kind === 'table' ? (
        <>
          <p className="text-small text-text-muted">{t('builder.structured.mark')}</p>
          <div className="overflow-x-auto">
            <table className="w-full">
              <tbody>
                {Array.from({ length: rows }, (_, i) => (
                  <tr key={i}>
                    {Array.from({ length: q.columns }, (_, j) => {
                      const pos = i * q.columns + j;
                      const h = q.holes.indexOf(pos);
                      const coordinate = String(i + 1) + ', ' + String(j + 1);
                      return (
                        <td
                          className={h < 0 ? 'border border-border p-1' : 'border border-border bg-accent-soft p-1'}
                          key={j}
                        >
                          <div className="flex min-w-32 items-center">
                            {text(
                              h < 0 ? 'labels' : 'keys',
                              h < 0 ? pos : h,
                              t('builder.structured.cell') + ' ' + coordinate,
                            )}
                            <label className="inline-flex size-11 shrink-0 items-center justify-center">
                              <input
                                type="checkbox"
                                className="size-5 accent-accent"
                                aria-label={t('builder.structured.blank') + ' ' + coordinate}
                                checked={h >= 0}
                                disabled={h >= 0 && count === 1}
                                onChange={() => {
                                  table(q.columns, rows, pos);
                                }}
                              />
                            </label>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap gap-3">
            {[true, false].map((row) => {
              const label = t(row ? 'builder.structured.rows' : 'builder.structured.cols');
              return (
                <div key={label} className="flex items-center gap-2">
                  {label}
                  {[-1, 1].map((delta) => {
                    const dim = row ? rows : q.columns;
                    const lost =
                      delta < 0 &&
                      q.holes.every((pos) => (row ? pos >= (rows - 1) * q.columns : pos % q.columns === q.columns - 1));
                    return (
                      <button
                        className={quietButtonClass}
                        type="button"
                        key={delta}
                        disabled={lost || (delta < 0 ? dim <= 2 : dim >= (row ? 10 : 6))}
                        data-hint=""
                        aria-label={label + ' ' + t(delta < 0 ? 'builder.structured.remove' : 'builder.structured.add')}
                        onClick={() => {
                          table(q.columns + (row ? 0 : delta), rows + (row ? delta : 0));
                        }}
                      >
                        {delta < 0 ? '−' : '+'}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <>
          {kind === 'cloze' && !measurement ? (
            <p className="text-small text-text-muted">{t('builder.structured.gapHint')}</p>
          ) : null}
          {q.keys.map((_, i) => (
            <div className="flex flex-col gap-1" key={i}>
              {kind === 'cloze' ? fragment(i) : null}
              <div className="flex items-center gap-1">
                {kind === 'ordering' ? (
                  <button
                    type="button"
                    data-hint=""
                    aria-label={t('builder.structured.step') + ' ' + String(i + 1)}
                    onClick={(e) => {
                      e.currentTarget.parentElement?.querySelector('input')?.focus();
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
                    className="inline-flex size-11 shrink-0 cursor-grab items-center justify-center"
                    onDragStart={(e) => {
                      drag.current = i;
                      e.dataTransfer.setData('text/plain', String(i));
                    }}
                    onDragEnd={() => {
                      drag.current = null;
                    }}
                  >
                    ⠿ {i + 1}
                  </button>
                ) : null}
                {kind === 'matching' ? text('labels', i, t('builder.structured.item') + ' ' + String(i + 1)) : null}
                {text(
                  'keys',
                  i,
                  measurement
                    ? t(i === 0 ? 'structured.reading' : 'structured.uncertainty')
                    : t(kind === 'ordering' ? 'builder.structured.step' : 'structured.answer') + ' ' + String(i + 1),
                )}
                {kind === 'ordering'
                  ? [-1, 1].map((n) => (
                      <button
                        type="button"
                        key={n}
                        className={quietButtonClass}
                        data-hint=""
                        aria-label={t(n < 0 ? 'structured.up' : 'structured.down') + ' ' + String(i + 1)}
                        aria-disabled={i + n < 0 || i + n >= count}
                        onClick={() => {
                          shift(i, i + n);
                        }}
                      >
                        {n < 0 ? '↑' : '↓'}
                      </button>
                    ))
                  : null}
                {measurement ? null : (
                  <button
                    type="button"
                    data-hint=""
                    aria-label={t('builder.structured.remove') + ' ' + String(i + 1)}
                    disabled={count <= minCount || mergeErrors[i] !== undefined}
                    aria-describedby={mergeErrors[i]}
                    className={quietButtonClass}
                    onClick={() => {
                      remove(i);
                    }}
                  >
                    ×
                  </button>
                )}
                {mergeErrors[i] !== undefined ? (
                  <span className="text-danger" id={mergeErrors[i]}>
                    {t('fieldErrors.too_long')}
                  </span>
                ) : null}
              </div>
            </div>
          ))}
          {kind === 'cloze' ? fragment(count) : null}
          {measurement ? null : (
            <button
              type="button"
              className={quietButtonClass + ' self-start'}
              disabled={count >= maxCount}
              onClick={() => {
                reshape({ keys: [...q.keys, ''], labels: kind === 'ordering' ? [] : [...q.labels, ''] });
              }}
            >
              ＋{' '}
              {t(
                kind === 'matching'
                  ? 'builder.structured.pair'
                  : kind === 'ordering'
                    ? 'builder.structured.step'
                    : 'builder.structured.blank',
              )}
            </button>
          )}
        </>
      )}
      {error === undefined ? null : <p className="text-danger">{error}</p>}
      {measurement ? (
        <p className="text-small text-text-muted">
          {t('builder.structured.scale')} · {q.scale.join(' / ')}
        </p>
      ) : (
        <details>
          <summary className="min-h-11 cursor-pointer text-strong">
            {t('builder.structured.scale')} · {q.scale.join(' / ')}
          </summary>
          <div className="flex flex-wrap gap-3">
            {q.scale.map((score, i) => (
              <label className="flex w-24 flex-col gap-1 text-small" key={i}>
                {t('builder.structured.errors')} · {i}
                <input
                  className={fieldClass}
                  type="number"
                  min={0}
                  max={max}
                  readOnly={i === 0 || i === count}
                  value={score}
                  onChange={(e) => {
                    const x = Math.min(max, Math.max(0, Math.floor(Number(e.currentTarget.value) || 0)));
                    update({ scale: q.scale.map((v, j) => (i === j ? x : j < i ? Math.max(x, v) : Math.min(x, v))) });
                  }}
                />
              </label>
            ))}
          </div>
        </details>
      )}
    </fieldset>
  );
}
