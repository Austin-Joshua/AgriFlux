import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';

interface SearchableSelectProps {
  id?: string;
  label: string;
  helperText?: string;
  placeholder: string;
  options: string[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  error?: string;
}

const SearchableSelect: React.FC<SearchableSelectProps> = ({
  id,
  label,
  helperText,
  placeholder,
  options,
  value,
  onChange,
  disabled = false,
  required = false,
  error,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => opt.toLowerCase().includes(q));
  }, [options, query]);

  return (
    <div ref={containerRef} className="relative space-y-1">
      <label htmlFor={id} className="block text-xs font-semibold text-[var(--af-text,#1f2937)]">
        {label} {required && <span className="text-[#c58a62]">*</span>}
      </label>
      {helperText && (
        <p className="text-[11px] text-[var(--af-text-muted,#6b7280)]">{helperText}</p>
      )}

      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          if (disabled) return;
          setOpen((v) => !v);
          setQuery('');
        }}
        className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-left text-xs transition-colors ${
          disabled
            ? 'bg-[var(--af-surface-warm,#f3f4f6)] border-[var(--af-border,#e5e7eb)] text-[var(--af-text-muted,#9ca3af)] cursor-not-allowed opacity-70'
            : error
              ? 'bg-[var(--af-input-bg,#ffffff)] border-red-400 text-[var(--af-text,#111827)]'
              : 'bg-[var(--af-input-bg,#ffffff)] border-[var(--af-border-strong,#d1d5db)] text-[var(--af-text,#111827)] hover:border-[var(--af-primary,#477a46)]'
        }`}
      >
        <span className={value ? 'font-medium' : 'text-[var(--af-text-muted,#9ca3af)]'}>
          {value || placeholder}
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {value && !disabled && (
            <span
              role="button"
              tabIndex={0}
              aria-label={`Clear ${label}`}
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                  onChange('');
                }
              }}
              className="p-0.5 rounded hover:bg-[var(--af-surface-warm,#f3f4f6)] text-[var(--af-text-muted,#9ca3af)]"
            >
              <X size={13} />
            </span>
          )}
          <ChevronDown size={14} className="text-[var(--af-text-muted,#9ca3af)]" />
        </span>
      </button>

      {open && !disabled && (
        <div className="absolute z-40 mt-1 w-full rounded-xl border border-[var(--af-border-strong,#e5e7eb)] bg-[var(--af-surface,#ffffff)] shadow-lg overflow-hidden">
          <div className="p-2 border-b border-[var(--af-border,#f3f4f6)] flex items-center gap-2">
            <Search size={13} className="text-[var(--af-text-muted,#9ca3af)] shrink-0" />
            <input
              autoFocus
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${label.toLowerCase()}…`}
              className="w-full bg-transparent text-xs outline-none text-[var(--af-text,#111827)] placeholder:text-[var(--af-text-muted,#9ca3af)]"
            />
          </div>
          <ul role="listbox" className="max-h-56 overflow-y-auto py-1 af-scrollbar">
            {filtered.length === 0 ? (
              <li className="px-3 py-2 text-xs text-[var(--af-text-muted,#9ca3af)]">
                No matches found
              </li>
            ) : (
              filtered.map((opt) => (
                <li
                  key={opt}
                  role="option"
                  aria-selected={opt === value}
                  onClick={() => {
                    onChange(opt);
                    setOpen(false);
                    setQuery('');
                  }}
                  className={`px-3 py-2 text-xs cursor-pointer transition-colors ${
                    opt === value
                      ? 'bg-[var(--af-sage-soft,#dcebcf)] text-[var(--af-text,#20372a)] font-semibold'
                      : 'text-[var(--af-text-secondary,#374151)] hover:bg-[var(--af-surface-warm,#f3f4f6)] hover:text-[var(--af-text,#111827)]'
                  }`}
                >
                  {opt}
                </li>
              ))
            )}
          </ul>
        </div>
      )}

      {error && <p className="text-[11px] font-medium text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
};

export default SearchableSelect;
