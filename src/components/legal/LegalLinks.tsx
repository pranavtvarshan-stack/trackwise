import React from 'react';

export const LegalLinks: React.FC<{ className?: string }> = ({ className = '' }) => (
  <nav aria-label="Legal" className={`flex items-center gap-4 text-[11px] font-semibold ${className}`}>
    <a href="/privacy" className="hover:text-indigo-600 dark:hover:text-indigo-400 hover:underline">
      Privacy Policy
    </a>
    <a href="/terms" className="hover:text-indigo-600 dark:hover:text-indigo-400 hover:underline">
      Terms of Service
    </a>
  </nav>
);
