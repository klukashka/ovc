import { type KeyboardEvent, type ReactElement, type RefObject, useRef } from 'react';

import { fieldClass } from './Form.tsx';
import { CrossIcon, SearchIcon } from './icons.tsx';

export function SearchField({
  inputRef,
  id,
  name,
  value,
  label,
  placeholder,
  clearLabel,
  invalid = false,
  describedBy,
  maxLength,
  autoComplete,
  dir,
  onKeyDown,
  onValueChange,
}: {
  readonly inputRef?: RefObject<HTMLInputElement | null>;
  readonly id?: string;
  readonly name?: string;
  readonly value: string;
  readonly label?: string;
  readonly placeholder?: string;
  readonly clearLabel: string;
  readonly invalid?: boolean;
  readonly describedBy?: string;
  readonly maxLength?: number;
  readonly autoComplete?: string;
  readonly dir?: 'auto';
  readonly onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  readonly onValueChange: (value: string) => void;
}): ReactElement {
  const ownInput = useRef<HTMLInputElement>(null);
  const input = inputRef ?? ownInput;
  return (
    <div className="relative min-w-0">
      <span className="pointer-events-none absolute start-3 top-3.5 text-icon">
        <SearchIcon />
      </span>
      <input
        ref={input}
        id={id}
        name={name}
        type="search"
        value={value}
        aria-label={label}
        placeholder={placeholder ?? label}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
        maxLength={maxLength}
        autoComplete={autoComplete}
        dir={dir}
        onChange={(event) => {
          onValueChange(event.target.value);
        }}
        onKeyDown={onKeyDown}
        className={`${fieldClass} ps-10 ${value === '' ? '' : 'pe-11'} [&::-webkit-search-cancel-button]:appearance-none`}
      />
      {value === '' ? null : (
        <button
          type="button"
          data-hint=""
          aria-label={clearLabel}
          onClick={() => {
            onValueChange('');
            input.current?.focus();
          }}
          className="absolute end-0 top-0 inline-flex size-11 items-center justify-center rounded-full text-icon hover:bg-hover hover:text-text"
        >
          <CrossIcon size={16} />
        </button>
      )}
    </div>
  );
}
