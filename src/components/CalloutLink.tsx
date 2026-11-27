import { useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';

interface CalloutLinkProps {
  url: string;
  label: string;
  copyLabel: string;
}

/**
 * Clickable + copy-ready link block used inside callouts.
 */
export function CalloutLink({
  url,
  label,
  copyLabel,
}: CalloutLinkProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="callout-link-row">
      <a
        className="callout-link-anchor"
        href={url}
        target="_blank"
        rel="noreferrer noopener"
        title={url}
      >
        <ExternalLink size={13} /> {label}
      </a>
      <button
        type="button"
        className="btn callout-link-copy"
        onClick={() => void handleCopy()}
        title="Copy this link"
      >
        {copied ? <Check size={13} /> : <Copy size={13} />}
        {copied ? 'Copied' : copyLabel}
      </button>
      <span className="callout-link-url" title={url}>
        {url}
      </span>
    </div>
  );
}
