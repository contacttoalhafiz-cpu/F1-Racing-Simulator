import type { ButtonHTMLAttributes, ReactNode } from 'react';
import './Button.css';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost';
  size?: 'md' | 'lg';
  icon?: ReactNode;
  badge?: string;
  fullWidth?: boolean;
}

/**
 * Reusable motorsport-styled button supporting variants, icons, and milestone badges.
 */
export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  badge,
  fullWidth = false,
  className = '',
  children,
  disabled,
  ...rest
}: ButtonProps) {
  const classes = [
    'sim-btn',
    `sim-btn--${variant}`,
    `sim-btn--${size}`,
    fullWidth ? 'sim-btn--full' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button className={classes} disabled={disabled} {...rest}>
      <span className="sim-btn__content">
        {icon && <span className="sim-btn__icon">{icon}</span>}
        <span className="sim-btn__label">{children}</span>
      </span>
      {badge && <span className="sim-btn__badge">{badge}</span>}
    </button>
  );
}
