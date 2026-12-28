import React from 'react';

const Block: React.FC<{ className: string }> = ({ className }) => (
  <div className={`bg-strong/70 rounded-lg animate-pulse ${className}`} />
);

/** Holds the shape of the dashboard while saved data loads, so the page does not jump. */
export const PageSkeleton: React.FC = () => (
  <div role="status" aria-busy="true">
    <span className="sr-only">Loading your data…</span>
    <div aria-hidden="true" className="space-y-6">
      <Block className="h-10 w-full max-w-md" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card p-4 sm:p-5 space-y-3">
            <Block className="h-3 w-20" />
            <Block className="h-7 w-28" />
            <Block className="h-3 w-16" />
          </div>
        ))}
      </div>
      <div className="card p-5 space-y-4">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex items-center gap-3">
            <Block className="h-10 w-10 flex-shrink-0" />
            <Block className="h-4 flex-1" />
            <Block className="h-4 w-20" />
          </div>
        ))}
      </div>
    </div>
  </div>
);
