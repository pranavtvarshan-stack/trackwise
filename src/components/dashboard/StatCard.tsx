import React from 'react';
import { ChevronDown, LucideIcon } from 'lucide-react';

interface StatCardProps {
  label: string;
  value: string;
  valueClass?: string;
  icon: LucideIcon;
  tile: string; // block colour
  className?: string;
  isExpanded: boolean;
  onToggle: () => void;
  children: React.ReactNode; // the lines below the value
}

/** Coloured block with one figure. It opens the list of transactions behind it. */
export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  valueClass = 'text-fg',
  icon: Icon,
  tile,
  className = '',
  isExpanded,
  onToggle,
  children,
}) => (
  <button
    type="button"
    onClick={onToggle}
    aria-expanded={isExpanded}
    className={`min-w-0 flex flex-col justify-between gap-4 p-4 sm:p-5 rounded-3xl text-left transition-shadow hover:ring-2 hover:ring-line-strong ${tile} ${
      isExpanded ? 'ring-2 ring-accent-vivid' : ''
    } ${className}`}
  >
    <span className="w-full flex items-center gap-2 text-fg">
      <Icon size={18} aria-hidden="true" className="flex-shrink-0" />
      <span className="text-sm font-semibold truncate">{label}</span>
      <ChevronDown
        size={16}
        aria-hidden="true"
        className={`ml-auto flex-shrink-0 text-fg-muted transition-transform ${isExpanded ? 'rotate-180' : ''}`}
      />
    </span>
    <span className="block w-full">
      <span className={`block text-xl sm:text-2xl font-bold tracking-tight truncate ${valueClass}`} title={value}>
        {value}
      </span>
      <span className="block mt-1 text-xs text-fg-muted">{children}</span>
    </span>
  </button>
);
