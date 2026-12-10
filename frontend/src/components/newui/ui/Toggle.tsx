"use client";
interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  id?: string;
}

export function Toggle({ checked, onChange, label, id }: ToggleProps) {
  const inputId = id ?? label.replace(/\s+/g, '-').toLowerCase();
  return (
    <label htmlFor={inputId} className="flex cursor-pointer items-center gap-3 text-sm text-primary">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        id={inputId}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 rounded-full transition-colors duration-100 ${checked ? 'bg-accent' : 'bg-raised border border-line'}`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-primary shadow transition-transform duration-100 ${
            checked ? 'translate-x-[22px]' : 'translate-x-0.5'
          }`}
        />
      </button>
      {label}
    </label>
  );
}
