import { useId, type ReactElement, type Ref } from 'react';
import { fieldClass } from '../../../components/ui/Form.tsx';
export function MoneyField({
  name,
  label,
  value,
  onChange,
  error,
  required = true,
  disabled = false,
  inputRef,
}: {
  readonly name: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly error?: string | undefined;
  readonly required?: boolean;
  readonly disabled?: boolean;
  readonly inputRef?: Ref<HTMLInputElement>;
}): ReactElement {
  const id = useId();
  return (
    <div className="grid gap-1">
      <label className="text-label" htmlFor={id}>
        {label}
      </label>
      <input
        className={fieldClass}
        type="text"
        ref={inputRef}
        id={id}
        name={name}
        value={value}
        required={required}
        disabled={disabled}
        inputMode="decimal"
        autoComplete="off"
        onChange={(e) => {
          onChange(e.currentTarget.value);
        }}
        aria-invalid={error !== undefined}
        aria-describedby={error === undefined ? undefined : id + '-error'}
      />
      {error === undefined ? null : (
        <p id={id + '-error'} className="text-small text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
