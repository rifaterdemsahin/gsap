import { useEffect, useState } from 'react';
import { Code2, X, RefreshCw, AlertTriangle } from 'lucide-react';
import type { PresentationDeck } from '../schema/presentationSchema';
import {
  parsePresentationSource,
  SchemaValidationError,
  serializePresentationDeck,
} from '../engine/schemaLoader';
import { DrawerPanel } from './DrawerPanel';

interface SchemaInspectorDrawerProps {
  open: boolean;
  deck: PresentationDeck;
  activeFormat: 'yaml' | 'json';
  onLoadPresetUrl: (url: string) => void;
  onApplyEditedDeck: (deck: PresentationDeck, format: 'yaml' | 'json') => void;
  onClose: () => void;
}

export function SchemaInspectorDrawer({
  open,
  deck,
  activeFormat,
  onLoadPresetUrl,
  onApplyEditedDeck,
  onClose,
}: SchemaInspectorDrawerProps) {
  const [format, setFormat] = useState<'yaml' | 'json'>(activeFormat);
  const [editorText, setEditorText] = useState('');
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    if (open) {
      setEditorText(serializePresentationDeck(deck, format));
      setErrors([]);
    }
  }, [open, deck, format]);

  if (!open) return null;

  const handleApply = () => {
    try {
      const result = parsePresentationSource(editorText, format);
      setErrors([]);
      onApplyEditedDeck(result.deck, result.format);
    } catch (err) {
      if (err instanceof SchemaValidationError) {
        setErrors(err.issues);
      } else {
        setErrors([err instanceof Error ? err.message : String(err)]);
      }
    }
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <DrawerPanel className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div className="drawer-title">
            <Code2 size={18} color="#22d3ee" />
            External Schema Inspector
          </div>
          <button type="button" className="btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="drawer-body">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button
              type="button"
              className="btn"
              onClick={() =>
                onLoadPresetUrl('./presentations/architecture-keynote.yaml')
              }
            >
              Load Keynote (.yaml)
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => onLoadPresetUrl('./presentations/quick-demo.json')}
            >
              Load Compact Demo (.json)
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setFormat((f) => (f === 'yaml' ? 'json' : 'yaml'))}
            >
              View as {format === 'yaml' ? 'JSON' : 'YAML'}
            </button>
          </div>

          {errors.length > 0 && (
            <div className="callout-card tone-warning">
              <div
                className="callout-title"
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}
              >
                <AlertTriangle size={15} /> Zod Schema Validation Failed
              </div>
              <ul style={{ paddingLeft: 18, fontSize: 12.5 }}>
                {errors.map((err) => (
                  <li key={err}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            <label className="field-label">
              Live {format.toUpperCase()} Presentation Source (Editable)
            </label>
            <textarea
              className="text-area mono"
              style={{ flex: 1, minHeight: 380 }}
              value={editorText}
              onChange={(e) => setEditorText(e.target.value)}
            />
          </div>

          <button type="button" className="btn btn-primary" onClick={handleApply}>
            <RefreshCw size={14} /> Validate with Zod & Hot-Reload Stage
          </button>
        </div>
      </DrawerPanel>
    </div>
  );
}
