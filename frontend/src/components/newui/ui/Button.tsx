"use client";
import { forwardRef } from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  loadingLabel?: string;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-accent text-accent-text font-semibold shadow-[0_2px_0_var(--accent-pressed)] hover:bg-accent-hover active:translate-y-[2px] active:shadow-none',
  secondary:
    'bg-raised text-primary border border-line hover:bg-hoverbg active:translate-y-px',
  ghost: 'bg-transparent text-muted hover:bg-hoverbg hover:text-primary',
  danger:
    'bg-error/15 text-error border border-error/40 hover:bg-error/25 active:translate-y-px',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'min-h-[36px] px-3 text-sm',
  md: 'min-h-[44px] px-4 text-sm',
  lg: 'min-h-[48px] px-6 text-base',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { variant = 'primary', size = 'md', loading, loadingLabel, className = '', children, disabled, ...rest },
    ref
  ) => {
    const isDisabled = disabled || loading;
    return (
      <button
        ref={ref}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        className={`inline-flex items-center justify-center gap-2 rounded-control transition-colors duration-100 active:duration-80
          ${variantClasses[variant]} ${sizeClasses[size]}
          ${isDisabled ? 'opacity-50 cursor-not-allowed active:translate-y-0' : 'cursor-pointer'}
          ${className}`}
        {...rest}
      >
        {loading ? (loadingLabel ?? children) : children}
      </button>
    );
  }
);
Button.displayName = 'Button';
