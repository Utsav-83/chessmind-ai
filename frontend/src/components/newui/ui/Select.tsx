"use client";
import { ReactNode } from 'react';

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  children: ReactNode;
}

export function Select({ label, children, className = '', ...rest }: SelectProps) {
  const id = rest.id ?? label.replace(/\s+/g, '-').toLowerCase();
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={id} className="text-xs font-medium text-muted">
        {label}
      </label>
      <select
        id={id}
        className="min-h-[44px] rounded-control border border-line bg-raised px-3 text-sm text-primary focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-accent"
        {...rest}
      >
        {children}
      </select>
    </div>
  );
}
