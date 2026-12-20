import { useState } from 'react';
import { Mail, Send, X, CheckCircle2, AlertTriangle } from 'lucide-react';
import { DrawerPanel } from './DrawerPanel';

interface SendEmailDrawerProps {
  open: boolean;
  onClose: () => void;
}

const DEFAULT_SUBJECT =
  '🎓 Cambridge AI Academy — Presentation Links & Skool Video Recordings';

const DEFAULT_BODY = `👋 Hi everyone!

Thank you for joining tonight's Cambridge AI Academy session! 🚀✨

Here are all the links from our presentation (also printed on the 📄 paper sheet on your table):

📶 Venue Wi-Fi Network: HRSFC Wi-Fi
🔑 Wi-Fi Password: Hills@Road1974

🎬 Live Interactive Presentation: https://kineticdeck-gsap.fly.dev/
👨‍🏫 Instructor Rifat Erdem Sahin (LinkedIn): https://www.linkedin.com/in/rifaterdemsahin/
🌟 Co-Host Marianna: https://www.linkedin.com/search/results/all/?keywords=Marianna%20Cambridge%20AI%20Academy
🎥 Recorded Session Videos (Delivery Pilot Skool): https://www.skool.com/delivery-pilot-8938

See you in the community! 🧠✨
— Cambridge AI Academy Team`;

export function SendEmailDrawer({ open, onClose }: SendEmailDrawerProps) {
  const [recipients, setRecipients] = useState('');
  const [subject, setSubject] = useState(DEFAULT_SUBJECT);
  const [body, setBody] = useState(DEFAULT_BODY);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  if (!open) return null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const toList = recipients
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter((s) => s.includes('@'));

    if (toList.length === 0) {
      setResult({
        ok: false,
        message: 'Please enter at least one valid email address.',
      });
      return;
    }

    setSending(true);
    setResult(null);

    try {
      const response = await fetch('/api/send-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: toList,
          subject: subject.trim(),
          text: body,
        }),
      });

      const data = (await response.json()) as {
        ok?: boolean;
        provider?: string;
        id?: string;
        error?: string;
      };

      if (!response.ok || !data.ok) {
        setResult({
          ok: false,
          message:
            data.error ||
            `Email API returned HTTP ${response.status}. Check Fly.io email secrets.`,
        });
      } else {
        setResult({
          ok: true,
          message: `✅ Sent to ${toList.length} recipient(s) via ${data.provider || 'email API'}${data.id ? ` (ID: ${data.id})` : ''}!`,
        });
      }
    } catch (err) {
      setResult({
        ok: false,
        message: `Network error calling /api/send-email: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <DrawerPanel className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div className="drawer-title">
            <Mail size={18} color="#34d399" />
            📧 Send Follow-Up Email
          </div>
          <button type="button" className="btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="drawer-body">
          <form onSubmit={handleSend} className="block-card" style={{ padding: 16 }}>
            <div className="block-heading">
              🎓 Send Presentation Links & Skool Recording Info
            </div>

            <div>
              <label className="field-label">
                Recipients (comma, space, or newline separated)
              </label>
              <textarea
                className="text-area mono"
                rows={3}
                value={recipients}
                onChange={(e) => setRecipients(e.target.value)}
                placeholder="attendee1@example.com, attendee2@example.com"
              />
            </div>

            <div>
              <label className="field-label">Subject</label>
              <input
                className="text-input"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              />
            </div>

            <div>
              <label className="field-label">Email Body</label>
              <textarea
                className="text-area"
                rows={11}
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />
            </div>

            {result && (
              <div
                className={`callout-card ${result.ok ? 'tone-info' : 'tone-warning'}`}
                style={{ padding: 12 }}
              >
                <div
                  className="callout-title"
                  style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                >
                  {result.ok ? (
                    <CheckCircle2 size={15} color="#34d399" />
                  ) : (
                    <AlertTriangle size={15} color="#fb7185" />
                  )}
                  {result.ok ? 'Email Dispatched' : 'Email Error'}
                </div>
                <p className="callout-body" style={{ fontSize: 12.5 }}>
                  {result.message}
                </p>
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary"
              disabled={sending || !recipients.trim()}
            >
              <Send size={14} />
              {sending ? 'Sending...' : '🚀 Send Email Now'}
            </button>
          </form>
        </div>
      </DrawerPanel>
    </div>
  );
}
