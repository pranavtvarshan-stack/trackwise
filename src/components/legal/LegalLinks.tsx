import React from 'react';

export const LegalLinks: React.FC<{ className?: string }> = ({ className = '' }) => (
  <nav aria-label="Legal" className={`flex items-center gap-4 text-xs font-semibold ${className}`}>
    <a href="/privacy" className="inline-flex items-center min-h-[36px] hover:text-accent-text hover:underline">
      Privacy Policy
    </a>
    <a href="/terms" className="inline-flex items-center min-h-[36px] hover:text-accent-text hover:underline">
      Terms of Service
    </a>
  </nav>
);
