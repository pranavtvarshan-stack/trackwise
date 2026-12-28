import React from 'react';

interface ProgressBarProps {
  percentage: number;
  label: string;
  tone: 'income' | 'warn' | 'expense' | 'accent';
}

const TONES = {
  income: 'bg-income-vivid',
  warn: 'bg-warn-vivid',
  expense: 'bg-expense-vivid',
  accent: 'bg-accent-vivid',
};

/** Animates with a transform, so the browser does not have to lay out the page again. */
export const ProgressBar: React.FC<ProgressBarProps> = ({ percentage, label, tone }) => {
  const filled = Math.min(Math.max(percentage, 0), 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={filled}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuetext={`${percentage}%`}
      className="w-full h-2 bg-strong rounded-full overflow-hidden"
    >
      <div
        className={`h-full w-full rounded-full origin-left transition-transform duration-300 ${TONES[tone]}`}
        style={{ transform: `scaleX(${filled / 100})` }}
      />
    </div>
  );
};
