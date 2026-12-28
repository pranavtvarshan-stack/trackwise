import React from 'react';
import { AlertTriangle, ExternalLink, X } from 'lucide-react';

interface NoticeProps {
  tone: 'error' | 'warning';
  messages: string[];
  linkUrl?: string | null;
  linkLabel?: string;
  onDismiss?: () => void;
}

const TONES = {
  error: 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200',
  warning: 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-200',
};

/** Full-width banner for problems the user should know about but that do not stop the app. */
export const Notice: React.FC<NoticeProps> = ({ tone, messages, linkUrl, linkLabel, onDismiss }) => (
  <div role={tone === 'error' ? 'alert' : 'status'} className={`border-b text-xs font-medium ${TONES[tone]}`}>
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex items-start gap-2.5">
      <AlertTriangle size={15} className="flex-shrink-0 mt-0.5" />
      <div className="flex-1 min-w-0 space-y-1 max-h-40 overflow-y-auto">
        {messages.map((message) => (
          <p key={message} className="break-words">
            {message}
          </p>
        ))}
        {linkUrl && (
          <a href={linkUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-bold underline">
            {linkLabel}
            <ExternalLink size={11} />
          </a>
        )}
      </div>
      {onDismiss && (
        <button onClick={onDismiss} aria-label="Dismiss" className="p-1 -m-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10">
          <X size={15} />
        </button>
      )}
    </div>
  </div>
);
