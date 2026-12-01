import React, { useEffect, useState } from 'react';

interface NumericInputProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  integer?: boolean;
  fallback?: number;
  onChange: (next: number) => void;
  className?: string;
  ariaLabel?: string;
  showSteppers?: boolean;
}

function roundToStep(num: number, step: number, integer: boolean): number {
  if (integer) return Math.round(num);
  const decimals = (String(step).split('.')[1] || '').length;
  return Number(num.toFixed(Math.max(2, decimals)));
}

export const NumericInput: React.FC<NumericInputProps> = ({
  value,
  min,
  max,
  step = 1,
  integer = false,
  fallback,
  onChange,
  className = '',
  ariaLabel,
  showSteppers = false,
}) => {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(() => String(value));

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const clampValue = (num: number): number => {
    const clamped = Math.max(min, Math.min(max, num));
    return roundToStep(clamped, step, integer);
  };

  const commitDraft = (raw: string) => {
    const normalized = raw.replace(',', '.').trim();
    const parsed = Number(normalized);
    if (!normalized || !Number.isFinite(parsed)) {
      const resetVal = fallback !== undefined ? clampValue(fallback) : clampValue(value);
      setDraft(String(resetVal));
      onChange(resetVal);
      return;
    }
    const next = clampValue(parsed);
    setDraft(String(next));
    onChange(next);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const allowed = integer ? /^-?\d*$/ : /^-?\d*[.,]?\d*$/;
    if (!allowed.test(raw)) return;

    setDraft(raw);

    const normalized = raw.replace(',', '.').trim();
    if (!normalized || normalized === '-' || normalized.endsWith('.')) return;
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed)) return;

    if (parsed >= min && parsed <= max) {
      onChange(roundToStep(parsed, step, integer));
    } else if (parsed > max) {
      onChange(max);
    }
  };

  const handleStep = (dir: -1 | 1) => {
    const base = Number.isFinite(Number(draft.replace(',', '.')))
      ? Number(draft.replace(',', '.'))
      : value;
    const next = clampValue(base + dir * step);
    setDraft(String(next));
    onChange(next);
  };

  const inputEl = (
    <input
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      aria-label={ariaLabel}
      value={draft}
      onFocus={(e) => {
        setFocused(true);
        e.currentTarget.select();
      }}
      onBlur={() => {
        setFocused(false);
        commitDraft(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commitDraft(draft);
          e.currentTarget.blur();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          handleStep(1);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          handleStep(-1);
        }
      }}
      onChange={handleInputChange}
      className={className}
    />
  );

  if (!showSteppers) {
    return inputEl;
  }

  return (
    <div className="mt-1 flex items-stretch rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 overflow-hidden focus-within:ring-2 focus-within:ring-blue-500">
      <input
        type="text"
        inputMode={integer ? 'numeric' : 'decimal'}
        aria-label={ariaLabel}
        value={draft}
        onFocus={(e) => {
          setFocused(true);
          e.currentTarget.select();
        }}
        onBlur={() => {
          setFocused(false);
          commitDraft(draft);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commitDraft(draft);
            e.currentTarget.blur();
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            handleStep(1);
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            handleStep(-1);
          }
        }}
        onChange={handleInputChange}
        className="w-full min-w-0 px-3 py-2 text-sm font-mono tabular-nums bg-transparent text-zinc-900 dark:text-zinc-100 focus:outline-none"
      />
      <button
        type="button"
        onClick={() => handleStep(1)}
        aria-label="Tăng"
        className="px-2.5 text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-700/70 border-l border-zinc-300 dark:border-zinc-700 transition-colors"
      >
        +
      </button>
      <button
        type="button"
        onClick={() => handleStep(-1)}
        aria-label="Giảm"
        className="px-2.5 text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-700/70 border-l border-zinc-300 dark:border-zinc-700 transition-colors"
      >
        −
      </button>
    </div>
  );
};
