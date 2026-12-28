import React from 'react';
import { Wallet } from 'lucide-react';

/** In a narrow header the badge, then the name, wraps out of view instead of being cut in half. */
export const Brand: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`flex items-center ${className}`}>
    <div className="flex flex-wrap h-9 overflow-hidden gap-x-2.5 min-w-0">
      <span className="w-9 h-9 rounded-xl bg-hero text-hero-gold flex items-center justify-center">
        <Wallet size={18} aria-hidden="true" />
      </span>
      <span className="h-9 flex items-center text-lg font-bold tracking-tight text-fg">TrackWise</span>
      <span className="h-9 flex items-center">
        <span className="text-xs font-semibold px-1.5 py-0.5 rounded-md bg-accent-soft text-accent-text">Pro</span>
      </span>
    </div>
  </div>
);
