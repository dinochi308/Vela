import React, { useCallback, useState } from 'react';
import { Check, Copy, Terminal } from 'lucide-react';
import type { StylePreset, Translations } from '../i18n/translations';

export interface CodeBlockProps {
  readonly className?: string;
  readonly children?: React.ReactNode;
  readonly stylePreset?: StylePreset;
  readonly t: Translations;
}

function extractText(node: React.ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join('');
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return '';
}

export function CodeBlock({ className, children, stylePreset = 'swiss', t }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  const isSwiss = stylePreset === 'swiss';
  const isPaper = stylePreset === 'paper';
  const isMono = stylePreset === 'mono';
  const isTerminal = stylePreset === 'terminal';

  const containerRadius = isTerminal
    ? 'rounded-none'
    : isMono
      ? 'rounded-[2px]'
      : isSwiss
        ? 'rounded-[4px]'
        : 'rounded-lg';

  const btnRadius = isTerminal
    ? 'rounded-none'
    : isMono
      ? 'rounded-[2px]'
      : isSwiss
        ? 'rounded-[3px]'
        : 'rounded';

  const match = /language-([\w-]+)/.exec(className ?? '');
  const language = match ? match[1].toUpperCase() : 'TEXT';
  const rawCode = extractText(children).replace(/\n$/, '');

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(rawCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }, [rawCode]);

  return (
    <div
      className={`my-6 border ${
        isTerminal ? 'border-outline' : 'border-outline-variant'
      } bg-surface-container-low overflow-hidden ${containerRadius} ${
        isPaper ? 'paper-breakout nordic-breakout' : ''
      }`}
    >
      <div className="flex items-center justify-between px-4 py-2 bg-surface-container border-b border-outline-variant">
        <div className="flex items-center gap-2 text-xs font-mono text-on-surface-muted">
          {!isTerminal && (
            <Terminal className="w-3.5 h-3.5 text-on-surface-muted" strokeWidth={1.5} />
          )}
          <span className="text-[11px] uppercase tracking-wider">
            {isTerminal ? `[${language}]` : language}
          </span>
        </div>

        <button
          type="button"
          onClick={handleCopy}
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-mono text-on-surface-muted hover:text-on-surface hover:bg-surface-variant transition-colors ${btnRadius} ${
            isTerminal ? 'border border-outline-variant' : ''
          }`}
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-status-stable" strokeWidth={1.5} />
              <span className="text-status-stable">
                {isTerminal ? '[COPIED]' : t.copiedCode}
              </span>
            </>
          ) : (
            <>
              {!isTerminal && <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />}
              <span>{isTerminal ? '[COPY]' : t.copyCode}</span>
            </>
          )}
        </button>
      </div>

      <pre className="p-4 overflow-x-auto text-[0.88em] leading-relaxed font-mono bg-surface-dim/55">
        <code className={className}>{children}</code>
      </pre>
    </div>
  );
}
