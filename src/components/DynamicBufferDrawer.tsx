import { useState } from 'react';
import {
  Sparkles,
  X,
  Send,
  Play,
  Trash2,
  Settings,
  CheckCircle2,
  Loader2,
  AlertTriangle,
  Image as ImageIcon,
} from 'lucide-react';
import type { DynamicBufferItem } from '../engine/dynamicBuffer';
import type { LlmProviderConfig } from '../services/llmShowGenerator';
import type { AskAiResult } from '../services/askAiApi';
import { DrawerPanel } from './DrawerPanel';

interface DynamicBufferDrawerProps {
  open: boolean;
  items: DynamicBufferItem[];
  llmConfig: LlmProviderConfig;
  onUpdateLlmConfig: (cfg: LlmProviderConfig) => void;
  onSubmitQuestion: (
    questionText: string,
    askedBy: string,
    priority: 'normal' | 'high',
  ) => void;
  onAskAi: (questionText: string) => Promise<AskAiResult>;
  onInjectShow: (questionId: string) => void;
  onRemoveItem: (questionId: string) => void;
  onClose: () => void;
}

const SAMPLE_QUESTIONS = [
  'How do you guarantee 60fps latency while an LLM generates a Show?',
  'How do you stop LLM hallucinations from breaking the presentation DOM?',
  'How does post-delivery transcript pacing isolate Q&A detour time?',
];

export function DynamicBufferDrawer({
  open,
  items,
  llmConfig,
  onUpdateLlmConfig,
  onSubmitQuestion,
  onAskAi,
  onInjectShow,
  onRemoveItem,
  onClose,
}: DynamicBufferDrawerProps) {
  const [questionText, setQuestionText] = useState('');
  const [askedBy, setAskedBy] = useState('Audience Member');
  const [priority, setPriority] = useState<'normal' | 'high'>('normal');
  const [showLlmSettings, setShowLlmSettings] = useState(false);
  const [aiResult, setAiResult] = useState<AskAiResult | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const question = questionText.trim();
    if (!question) return;

    onSubmitQuestion(question, askedBy, priority);
    setQuestionText('');
    setAiResult(null);
    setAiError(null);
    setAiLoading(true);

    onAskAi(question)
      .then((result) => setAiResult(result))
      .catch((err) =>
        setAiError(err instanceof Error ? err.message : String(err)),
      )
      .finally(() => setAiLoading(false));
  };

  const hasRemoteLlm = Boolean(llmConfig.endpoint && llmConfig.apiKey);

  return (
    <div
      className="drawer-backdrop modal-backdrop"
      onClick={onClose}
    >
      <DrawerPanel
        className="drawer-panel modal-panel"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-header">
          <div className="drawer-title">
            <Sparkles size={18} color="#fbbf24" />
            Audience Question · AI Answer
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn"
              onClick={() => setShowLlmSettings((v) => !v)}
              title="Configure LLM Provider"
            >
              <Settings size={14} />
              {hasRemoteLlm ? 'Remote LLM' : 'Local Synth'}
            </button>
            <button type="button" className="btn" onClick={onClose}>
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="drawer-body">
          {showLlmSettings && (
            <div className="block-card" style={{ padding: 14 }}>
              <div className="block-heading">LLM Provider (Optional)</div>
              <p style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                Leave blank to use the deterministic Local Architectural
                Synthesizer offline. Configure any OpenAI-compatible endpoint
                for live cloud synthesis.
              </p>
              <div>
                <label className="field-label">Endpoint URL</label>
                <input
                  className="text-input"
                  value={llmConfig.endpoint ?? ''}
                  onChange={(e) =>
                    onUpdateLlmConfig({ ...llmConfig, endpoint: e.target.value })
                  }
                  placeholder="https://api.openai.com/v1/chat/completions"
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label className="field-label">Model</label>
                  <input
                    className="text-input"
                    value={llmConfig.model ?? ''}
                    onChange={(e) =>
                      onUpdateLlmConfig({ ...llmConfig, model: e.target.value })
                    }
                    placeholder="gpt-4o-mini"
                  />
                </div>
                <div>
                  <label className="field-label">API Key</label>
                  <input
                    className="text-input"
                    type="password"
                    value={llmConfig.apiKey ?? ''}
                    onChange={(e) =>
                      onUpdateLlmConfig({ ...llmConfig, apiKey: e.target.value })
                    }
                    placeholder="sk-..."
                  />
                </div>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="block-card" style={{ padding: 16 }}>
            <div className="block-heading">Ingest Live Audience Question</div>
            <div>
              <label className="field-label">Question</label>
              <textarea
                className="text-area"
                rows={3}
                value={questionText}
                onChange={(e) => setQuestionText(e.target.value)}
                placeholder="Type an audience question to synthesize a live animated Show segment..."
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 10 }}>
              <div>
                <label className="field-label">Asked By</label>
                <input
                  className="text-input"
                  value={askedBy}
                  onChange={(e) => setAskedBy(e.target.value)}
                />
              </div>
              <div>
                <label className="field-label">Priority</label>
                <select
                  className="text-input"
                  value={priority}
                  onChange={(e) =>
                    setPriority(e.target.value as 'normal' | 'high')
                  }
                >
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                </select>
              </div>
            </div>

            <div className="preset-chips">
              {SAMPLE_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  className="preset-chip"
                  onClick={() => setQuestionText(q)}
                >
                  + {q.slice(0, 44)}…
                </button>
              ))}
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={!questionText.trim() || aiLoading}
            >
              <Send size={14} /> Ask AI + Queue Show
            </button>
          </form>

          {(aiLoading || aiResult || aiError) && (
            <section className="qa-ai-card">
              <div className="qa-ai-header">
                <span>
                  <Sparkles size={15} /> AI Answer
                </span>
                {aiResult && (
                  <span className="qa-ai-provider">
                    {aiResult.provider}
                  </span>
                )}
              </div>

              {aiLoading && (
                <div className="qa-ai-loading">
                  <Loader2 size={16} className="spin" />
                  Asking Gemini for a text answer and infographic…
                </div>
              )}

              {aiError && (
                <div className="qa-ai-error">
                  <AlertTriangle size={14} /> {aiError}
                </div>
              )}

              {aiResult && (
                <>
                  <p className="qa-ai-text">{aiResult.answer}</p>
                  <div className="qa-ai-infographic-wrap">
                    <div className="qa-ai-infographic-label">
                      <ImageIcon size={13} /> Infographic ·{' '}
                      {aiResult.imageModel}
                    </div>
                    <img
                      className="qa-ai-infographic"
                      src={aiResult.infographicDataUrl}
                      alt="AI-generated answer infographic"
                    />
                  </div>
                </>
              )}
            </section>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="block-heading">
              Runtime Buffer Queue ({items.length})
            </div>

            {items.length === 0 && (
              <div
                className="block-card"
                style={{
                  padding: 18,
                  color: 'var(--text-muted)',
                  fontSize: 13,
                  textAlign: 'center',
                }}
              >
                No audience questions buffered yet. Submit one above to test
                non-destructive FSM Show injection.
              </div>
            )}

            {items.map((item) => (
              <div
                key={item.question.id}
                className="block-card"
                style={{ padding: 14, gap: 10 }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {item.question.askedBy}
                    {item.latencyMs ? ` · ${item.latencyMs}ms` : ''}
                  </span>
                  <span className={`status-pill ${item.status}`}>
                    {item.status}
                  </span>
                </div>

                <div style={{ fontSize: 14, fontWeight: 600 }}>
                  {item.question.questionText}
                </div>

                {item.generatedSlide && (
                  <div
                    style={{
                      fontSize: 12,
                      color: 'var(--text-secondary)',
                      fontFamily: 'var(--font-mono)',
                    }}
                  >
                    Zod Validated · {item.generatedSlide.blocks.length} blocks ·{' '}
                    {item.generatedSlide.reveals.length} GSAP reveals
                  </div>
                )}

                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  {item.status === 'ready' && (
                    <button
                      type="button"
                      className="btn btn-amber"
                      onClick={() => onInjectShow(item.question.id)}
                    >
                      <Play size={13} /> Inject Show onto Stage
                    </button>
                  )}
                  {item.status === 'completed' && (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: 12,
                        color: 'var(--accent-emerald)',
                      }}
                    >
                      <CheckCircle2 size={14} /> Delivered
                    </span>
                  )}
                  <button
                    type="button"
                    className="btn"
                    onClick={() => onRemoveItem(item.question.id)}
                    title="Remove from buffer"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </DrawerPanel>
    </div>
  );
}
