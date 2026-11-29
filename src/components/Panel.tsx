import type { ReactNode } from 'react';
import './Panel.css';

export interface PanelProps {
  title?: string;
  subtitle?: string;
  children: ReactNode;
  className?: string;
}

/**
 * Reusable motorsport carbon-glass container panel.
 */
export function Panel({ title, subtitle, children, className = '' }: PanelProps) {
  return (
    <section className={`sim-panel ${className}`.trim()}>
      {(title || subtitle) && (
        <header className="sim-panel__header">
          {title && <h2 className="sim-panel__title">{title}</h2>}
          {subtitle && <p className="sim-panel__subtitle">{subtitle}</p>}
        </header>
      )}
      <div className="sim-panel__body">{children}</div>
    </section>
  );
}
