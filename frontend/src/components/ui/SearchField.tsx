import { type ReactElement, type RefObject, useRef } from 'react';

import { fieldClass } from './Form.tsx';
import { CrossIcon, SearchIcon } from './icons.tsx';

export function SearchField({
  inputRef,
  value,
  label,
  clearLabel,
  invalid = false,
  describedBy,
  onValueChange,
}: {
  readonly inputRef?: RefObject<HTMLInputElement | null>;
  readonly value: string;
  readonly label: string;
  readonly clearLabel: string;
  readonly invalid?: boolean;
  readonly describedBy?: string;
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
        type="search"
        value={value}
        aria-label={label}
        placeholder={label}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
        onChange={(event) => {
          onValueChange(event.target.value);
        }}
        className={`${fieldClass} ps-10 ${value === '' ? '' : 'pe-11'} [&::-webkit-search-cancel-button]:appearance-none`}
      />
      {value === '' ? null : (
        <button
          type="button"
          aria-label={clearLabel}
          onClick={() => {
            onValueChange('');
            input.current?.focus();
          }}
          className="absolute end-0 top-0 inline-flex size-11 items-center justify-center rounded-md text-icon hover:text-text"
        >
          <CrossIcon size={16} />
        </button>
      )}
    </div>
  );
}
