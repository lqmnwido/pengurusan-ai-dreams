import type { ReactNode } from 'react';

export default function Heading({
  title,
  description,
  count,
  children,
}: {
  title: string;
  description?: string;
  count?: number;
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="max-w-3xl min-w-0 space-y-1">
        <div className="flex items-center gap-3">
          <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
          {count !== undefined && (
            <span className="bg-surface-secondary text-text-secondary rounded-md px-2 py-0.5 text-xs tabular-nums">
              {count.toLocaleString()}
            </span>
          )}
        </div>
        {description && (
          <p className="text-text-secondary text-sm leading-relaxed">{description}</p>
        )}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}
