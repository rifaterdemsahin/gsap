import { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, X, RefreshCw, Copy, Check, CheckCircle2, AlertCircle } from 'lucide-react';
import { DrawerPanel } from './DrawerPanel';

interface AdminDrawerProps {
  open: boolean;
  onClose: () => void;
}

interface HealthStatus {
  ok?: boolean;
  service?: string;
  smtpConfigured?: boolean;
  smtpHost?: string | null;
  azureStorageConfigured?: boolean;
  azureContainer?: string;
}

export function AdminDrawer({ open, onClose }: AdminDrawerProps) {
  const [todoMarkdown, setTodoMarkdown] = useState<string>('');
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    try {
      const [todoRes, healthRes] = await Promise.allSettled([
        fetch('./TODO.md'),
        fetch('/api/health'),
      ]);

      if (todoRes.status === 'fulfilled' && todoRes.value.ok) {
        setTodoMarkdown(await todoRes.value.text());
      } else {
        setTodoMarkdown('Unable to load TODO.md.');
      }

      if (healthRes.status === 'fulfilled' && healthRes.value.ok) {
        setHealth((await healthRes.value.json()) as HealthStatus);
      } else {
        setHealth(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      void loadAdminData();
    }
  }, [open, loadAdminData]);

  if (!open) return null;

  const lines = todoMarkdown.split('\n');
  const completedCount = lines.filter((l) => l.trim().startsWith('- [x]')).length;
  const openCount = lines.filter((l) => l.trim().startsWith('- [ ]')).length;

  const handleCopyTodo = async () => {
    try {
      await navigator.clipboard.writeText(todoMarkdown);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = todoMarkdown;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <DrawerPanel
        className="drawer-panel"
        style={{ width: 'min(680px, 95vw)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-header">
          <div className="drawer-title">
            <ShieldCheck size={18} color="#34d399" />
            🛡️ Admin · TODO & System Health
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn"
              onClick={() => void handleCopyTodo()}
              title="Copy TODO.md markdown"
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? 'Copied!' : 'Copy TODO.md'}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => void loadAdminData()}
              title="Refresh TODO & health"
            >
              <RefreshCw size={14} />
            </button>
            <button type="button" className="btn" onClick={onClose}>
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="drawer-body">
          {/* Live Health Summary */}
          <div className="metrics-grid">
            <div className="metric-card" style={{ padding: 12 }}>
              <span className="metric-label">✅ Completed Tasks</span>
              <span className="metric-value" style={{ fontSize: 22 }}>
                {completedCount}
              </span>
            </div>
            <div className="metric-card" style={{ padding: 12 }}>
              <span className="metric-label">🚧 Open Gaps / TODOs</span>
              <span
                className="metric-value"
                style={{ fontSize: 22, color: 'var(--accent-amber)' }}
              >
                {openCount}
              </span>
            </div>
            <div className="metric-card" style={{ padding: 12 }}>
              <span className="metric-label">📧 SMTP Email API</span>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 13,
                  fontWeight: 600,
                  color: health?.smtpConfigured
                    ? 'var(--accent-emerald)'
                    : 'var(--accent-amber)',
                }}
              >
                {health?.smtpConfigured ? (
                  <>
                    <CheckCircle2 size={15} /> Configured ({health.smtpHost})
                  </>
                ) : (
                  <>
                    <AlertCircle size={15} /> Local Preview / Unverified
                  </>
                )}
              </span>
            </div>
            <div className="metric-card" style={{ padding: 12 }}>
              <span className="metric-label">☁️ Azure Blob Media</span>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 13,
                  fontWeight: 600,
                  color: health?.azureStorageConfigured
                    ? 'var(--accent-emerald)'
                    : 'var(--accent-amber)',
                }}
              >
                {health?.azureStorageConfigured ? (
                  <>
                    <CheckCircle2 size={15} /> Connected ({health.azureContainer})
                  </>
                ) : (
                  <>
                    <AlertCircle size={15} /> Fly.io Only
                  </>
                )}
              </span>
            </div>
          </div>

          {/* Rendered TODO.md */}
          <div className="block-card" style={{ padding: 16 }}>
            <div className="block-heading">
              📋 TODO.md (Completed Milestones & Known Gaps){' '}
              {loading ? '· Loading...' : ''}
            </div>
            <div className="todo-markdown-view">
              {lines.map((line, idx) => {
                const trimmed = line.trim();
                if (!trimmed) return <div key={idx} style={{ height: 6 }} />;
                if (trimmed.startsWith('# ')) {
                  return (
                    <h3
                      key={idx}
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontSize: 16,
                        marginTop: 6,
                        color: 'var(--accent-cyan)',
                      }}
                    >
                      {trimmed.slice(2)}
                    </h3>
                  );
                }
                if (trimmed.startsWith('## ')) {
                  return (
                    <h4
                      key={idx}
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontSize: 14.5,
                        marginTop: 10,
                        color: 'var(--text-primary)',
                      }}
                    >
                      {trimmed.slice(3)}
                    </h4>
                  );
                }
                if (trimmed.startsWith('### ')) {
                  return (
                    <div
                      key={idx}
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: 11.5,
                        marginTop: 8,
                        color: 'var(--accent-violet)',
                        textTransform: 'uppercase',
                      }}
                    >
                      {trimmed.slice(4)}
                    </div>
                  );
                }
                if (trimmed.startsWith('- [x] ')) {
                  return (
                    <div key={idx} className="todo-item done">
                      <span>✅</span>
                      <span>{trimmed.slice(6)}</span>
                    </div>
                  );
                }
                if (trimmed.startsWith('- [ ] ')) {
                  return (
                    <div key={idx} className="todo-item open">
                      <span>🚧</span>
                      <span>{trimmed.slice(6)}</span>
                    </div>
                  );
                }
                return (
                  <p
                    key={idx}
                    style={{
                      fontSize: 12.5,
                      color: 'var(--text-secondary)',
                      lineHeight: 1.5,
                      paddingLeft: line.startsWith('  ') ? 22 : 0,
                    }}
                  >
                    {trimmed.replace(/^>\s*/, '')}
                  </p>
                );
              })}
            </div>
          </div>
        </div>
      </DrawerPanel>
    </div>
  );
}
