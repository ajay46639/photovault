import React from 'react';
import { ExternalLink } from 'lucide-react';

export default function Footer({ className = '' }) {
  return (
    <footer className={`space-y-1 text-center text-xs text-slate-500 dark:text-slate-400 ${className}`}>
      <p className="flex items-center justify-center gap-1.5">
        <span>Built by</span>
        <a
          href="https://apcreationz.vercel.app"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-indigo-600 underline-offset-4 transition hover:text-indigo-500 hover:underline dark:text-indigo-400 dark:hover:text-indigo-300"
        >
          <span>apcreationz</span>
          <ExternalLink className="h-3 w-3" />
        </a>
      </p>
      <p className="flex items-center justify-center gap-1.5">
        <span>Contributed by</span>
        <a
          href="https://github.com/krishnapalpatidar660"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-indigo-600 underline-offset-4 transition hover:text-indigo-500 hover:underline dark:text-indigo-400 dark:hover:text-indigo-300"
        >
          <span>krishnapal</span>
          <ExternalLink className="h-3 w-3" />
        </a>
      </p>
    </footer>
  );
}

