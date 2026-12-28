import React from 'react';
import { LucideIcon } from 'lucide-react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  children?: React.ReactNode; // actions
}

export const EmptyState: React.FC<EmptyStateProps> = ({ icon: Icon, title, description, children }) => (
  <div className="flex flex-col items-center text-center px-4 py-10">
    <div className="w-12 h-12 rounded-full bg-muted text-fg-subtle flex items-center justify-center mb-3">
      <Icon size={22} strokeWidth={1.75} aria-hidden="true" />
    </div>
    <p className="text-sm font-semibold text-fg">{title}</p>
    {description && <p className="mt-1 text-sm text-fg-muted max-w-sm">{description}</p>}
    {children && <div className="mt-4 flex flex-wrap justify-center gap-2">{children}</div>}
  </div>
);
