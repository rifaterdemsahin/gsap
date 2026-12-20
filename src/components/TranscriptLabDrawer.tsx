import { useMemo, useState } from 'react';
import { FileText, X, Wand2, Download, Check } from 'lucide-react';
import type { PresentationDeck } from '../schema/presentationSchema';
import type { TelemetryEvent } from '../engine/presentationMachine';
import {
  analyzeTranscriptAndGeneratePatch,
  SAMPLE_DELIVERY_VTT,
} from '../engine/transcriptPacingEngine';
import { serializePresentationDeck } from '../engine/schemaLoader';
import { DrawerPanel } from './DrawerPanel';

interface TranscriptLabDrawerProps {
  open: boolean;
  deck: PresentationDeck;
  telemetry: TelemetryEvent[];
  onApplyPatchedDeck: (patchedDeck: PresentationDeck) => void;
  onClose: () => void;
}

export function TranscriptLabDrawer({
  open,
  deck,
  telemetry,
  onApplyPatchedDeck,
  onClose,
}: TranscriptLabDrawerProps) {
  const [rawTranscript, setRawTranscript] = useState(SAMPLE_DELIVERY_VTT);
  const [useLiveTelemetry, setUseLiveTelemetry] = useState(false);
  const [applied, setApplied] = useState(false);

  const report = useMemo(() => {
    try {
      return analyzeTranscriptAndGeneratePatch(
        deck,
        rawTranscript,
        useLiveTelemetry ? telemetry : undefined,
      );
    } catch {
      return null;
    }
  }, [deck, rawTranscript, useLiveTelemetry, telemetry]);

  if (!open) return null;

  const handleDownload = (format: 'yaml' | 'json') => {
    if (!report) return;
    const content = serializePresentationDeck(report.updatedDeck, format);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${deck.meta.id}-calibrated.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <DrawerPanel className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div className="drawer-title">
            <FileText size={18} color="#fb7185" />
            Post-Delivery Transcript & Pacing Lab
          </div>
          <button type="button" className="btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="drawer-body">
          <div className="block-card" style={{ padding: 14 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <span className="block-heading">
                WebVTT / SRT / Whisper JSON Input
              </span>
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 12,
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={useLiveTelemetry}
                  onChange={(e) => setUseLiveTelemetry(e.target.checked)}
                />
                Bind Live Telemetry ({telemetry.length} events)
              </label>
            </div>
            <textarea
              className="text-area mono"
              rows={7}
              value={rawTranscript}
              onChange={(e) => {
                setRawTranscript(e.target.value);
                setApplied(false);
              }}
            />
          </div>

          {report && (
            <>
              <div className="metrics-grid">
                <div className="metric-card" style={{ padding: 12 }}>
                  <span className="metric-label">Delivery Duration</span>
                  <span className="metric-value" style={{ fontSize: 22 }}>
                    {report.totalDurationSec}s
                  </span>
                </div>
                <div className="metric-card" style={{ padding: 12 }}>
                  <span className="metric-label">Overall Cadence</span>
                  <span className="metric-value" style={{ fontSize: 22 }}>
                    {report.overallWpm} WPM
                  </span>
                </div>
              </div>

              <div className="block-card" style={{ padding: 14 }}>
                <div className="block-heading">Per-Slide Pacing Diagnostics</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {report.slideMetrics.map((m) => (
                    <div
                      key={m.slideId}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: 'var(--bg-elevated)',
                        fontSize: 12.5,
                        gap: 8,
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 600 }}>{m.slideTitle}</div>
                        <div
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: 11,
                            color: 'var(--text-muted)',
                          }}
                        >
                          Actual {m.actualDurationSec}s vs Target{' '}
                          {m.plannedTargetSec}s · {m.measuredWpm} WPM
                          {m.detourDurationSec > 0
                            ? ` · Detour ${m.detourDurationSec}s`
                            : ''}
                        </div>
                      </div>
                      <span className={`status-pill ${m.status}`}>
                        {m.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="block-card" style={{ padding: 14 }}>
                <div className="block-heading">
                  Proposed Bulk Schema Patch ({report.patchOperations.length}{' '}
                  ops)
                </div>
                {report.patchOperations.length === 0 ? (
                  <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                    All slide pacing constraints are already calibrated within
                    tolerance.
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {report.patchOperations.map((op, i) => (
                      <div
                        key={`${op.path}-${i}`}
                        style={{
                          padding: '8px 10px',
                          borderRadius: 8,
                          background: '#090d16',
                          border: '1px solid var(--border-subtle)',
                          fontFamily: 'var(--font-mono)',
                          fontSize: 11.5,
                        }}
                      >
                        <div style={{ color: 'var(--accent-cyan)' }}>
                          {op.path}:{' '}
                          <span style={{ color: 'var(--accent-rose)' }}>
                            {op.previousValue}
                          </span>{' '}
                          →{' '}
                          <span style={{ color: 'var(--accent-emerald)' }}>
                            {op.proposedValue}
                          </span>
                        </div>
                        <div
                          style={{
                            color: 'var(--text-muted)',
                            fontFamily: 'var(--font-sans)',
                            marginTop: 2,
                          }}
                        >
                          {op.reason}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      onApplyPatchedDeck(report.updatedDeck);
                      setApplied(true);
                    }}
                  >
                    {applied ? <Check size={14} /> : <Wand2 size={14} />}
                    {applied ? 'Patch Applied to Live Deck' : 'Apply Bulk Patch'}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => handleDownload('yaml')}
                  >
                    <Download size={14} /> Export YAML
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => handleDownload('json')}
                  >
                    <Download size={14} /> Export JSON
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </DrawerPanel>
    </div>
  );
}
