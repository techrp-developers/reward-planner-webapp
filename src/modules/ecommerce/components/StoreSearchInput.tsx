import { Search, X } from 'lucide-react';
import { useRef } from 'react';

type StoreSearchInputProps = {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  label: string;
  clearLabel: string;
  placeholder: string;
  compact?: boolean;
  showSubmitButton?: boolean;
};

export default function StoreSearchInput({ value, onChange, onSubmit, label, clearLabel, placeholder, compact, showSubmitButton }: StoreSearchInputProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className={`flex min-w-0 items-center gap-2 rounded-xl border border-[#e4dce9] bg-[#faf8fc] px-3 text-[#695574] transition-colors focus-within:border-[#8b3ab5] focus-within:bg-white focus-within:ring-2 focus-within:ring-purple-100 ${compact ? 'h-10' : 'h-11'}`}>
      {!showSubmitButton && (
        <Search size={compact ? 15 : 18} aria-hidden="true" className="shrink-0 text-[#8b3ab5]" />
      )}
      <input
        ref={input}
        type="search"
        aria-label={label}
        enterKeyHint={onSubmit ? 'search' : undefined}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && value) {
            event.stopPropagation();
            onChange('');
          }
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) onSubmit?.();
        }}
        className={`min-w-0 flex-1 bg-transparent py-2 text-[#25192d] outline-none placeholder:text-[#695574] [&::-webkit-search-cancel-button]:hidden ${compact ? 'text-sm' : 'text-base sm:text-sm'}`}
      />
      {value && (
        <button
          type="button"
          aria-label={clearLabel}
          onClick={() => {
            onChange('');
            input.current?.focus();
          }}
          className="grid size-7 shrink-0 place-items-center rounded-md hover:bg-purple-100 hover:text-[#7C3AED] focus-visible:outline-2 focus-visible:outline-[#7C3AED]"
        >
          <X size={16} aria-hidden="true" />
        </button>
      )}
      {showSubmitButton && (
        <button
          type="button"
          aria-label="Run product search"
          disabled={!value.trim()}
          onClick={onSubmit}
          className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#8b3ab5] text-white transition-colors hover:bg-[#752c9c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8b3ab5] disabled:bg-purple-100 disabled:text-[#8b3ab5]"
        >
          <Search size={18} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
