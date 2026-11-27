import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Image as ImageIcon,
  Upload,
  X,
  Copy,
  Check,
  PlusCircle,
  Trash2,
  Link as LinkIcon,
  RefreshCw,
} from 'lucide-react';
import type { VisualBlock } from '../schema/presentationSchema';

export interface MediaAsset {
  name: string;
  url: string;
  contentType: string;
  size: number;
  createdOn: string | null;
}

interface MediaLibraryDrawerProps {
  open: boolean;
  onInsertBlockToSlide: (block: VisualBlock) => void;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function MediaLibraryDrawer({
  open,
  onInsertBlockToSlide,
  onClose,
}: MediaLibraryDrawerProps) {
  const [items, setItems] = useState<MediaAsset[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const fetchMedia = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/media');
      const data = (await res.json()) as {
        ok?: boolean;
        items?: MediaAsset[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(
          data.error ||
            'Unable to reach Azure Storage API (available on Fly.io production server).',
        );
      } else {
        setItems(data.items ?? []);
      }
    } catch (err) {
      setError(
        `Media API unreachable: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      void fetchMedia();
    }
  }, [open, fetchMedia]);

  if (!open) return null;

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 1800);
  };

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const commaIdx = result.indexOf(',');
          resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
        };
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsDataURL(file);
      });

      const res = await fetch('/api/media/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: file.name,
          contentType: file.type || 'image/png',
          dataBase64,
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        item?: MediaAsset;
        error?: string;
      };

      if (!res.ok || !data.ok || !data.item) {
        setError(data.error || `Upload failed (HTTP ${res.status})`);
      } else {
        setItems((prev) => [data.item!, ...prev]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDelete = async (name: string) => {
    try {
      const res = await fetch(`/api/media/file/${encodeURIComponent(name)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setItems((prev) => prev.filter((i) => i.name !== name));
      }
    } catch {
      // ignore
    }
  };

  const buildYamlSnippet = (asset: MediaAsset) => {
    const cleanId = `img-${asset.name.replace(/[^a-z0-9]+/gi, '-').slice(0, 28)}`;
    const fullUrl = `${window.location.origin}${asset.url}`;
    return `- id: ${cleanId}
  type: image
  src: "${fullUrl}"
  alt: "${asset.name}"
  caption: "📸 Uploaded via Azure Storage"
  maxHeightPx: 420`;
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div className="drawer-title">
            <ImageIcon size={18} color="#22d3ee" />
            📸 Azure Media Library
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn"
              onClick={() => void fetchMedia()}
              title="Refresh Azure Blob list"
            >
              <RefreshCw size={14} />
            </button>
            <button type="button" className="btn" onClick={onClose}>
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="drawer-body">
          <div className="block-card" style={{ padding: 16 }}>
            <div className="block-heading">☁️ Upload Picture to Azure Blob Storage</div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
              style={{ display: 'none' }}
              onChange={(e) => void handleFileSelected(e.target.files?.[0])}
            />
            <button
              type="button"
              className="btn btn-primary"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={15} />
              {uploading ? 'Uploading to Azure Storage...' : '📤 Choose Picture to Upload (PNG / JPG / WEBP / SVG)'}
            </button>
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              💡 Uploaded images are persisted in Azure Blob Storage container{' '}
              <code>kineticdeck-media</code>. Copy the YAML snippet or URL to
              reference them anywhere, or insert directly onto the current slide!
            </p>
          </div>

          {error && (
            <div className="callout-card tone-warning" style={{ padding: 12 }}>
              <div className="callout-title">⚠️ Storage Notice</div>
              <p className="callout-body" style={{ fontSize: 12.5 }}>
                {error}
              </p>
            </div>
          )}

          <div className="block-heading">
            🖼️ Stored Pictures ({items.length}) {loading ? '· Loading...' : ''}
          </div>

          {!loading && items.length === 0 && !error && (
            <div
              className="block-card"
              style={{
                padding: 18,
                color: 'var(--text-muted)',
                fontSize: 13,
                textAlign: 'center',
              }}
            >
              No pictures uploaded yet. Upload your first image above! 📸
            </div>
          )}

          <div className="media-grid">
            {items.map((asset) => {
              const fullUrl = `${window.location.origin}${asset.url}`;
              const isUrlCopied = copiedKey === `url:${asset.name}`;
              const isYamlCopied = copiedKey === `yaml:${asset.name}`;
              return (
                <div key={asset.name} className="media-card">
                  <img
                    src={asset.url}
                    alt={asset.name}
                    className="media-thumb"
                    loading="lazy"
                  />
                  <div className="media-meta">
                    <span className="media-name" title={asset.name}>
                      {asset.name}
                    </span>
                    <span className="media-size">{formatBytes(asset.size)}</span>
                  </div>
                  <div className="media-actions">
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ padding: '5px 8px', fontSize: 11.5 }}
                      onClick={() => {
                        onInsertBlockToSlide({
                          id: `img-${Date.now().toString(36)}`,
                          type: 'image',
                          src: asset.url,
                          alt: asset.name,
                          caption: `📸 ${asset.name}`,
                          maxHeightPx: 420,
                        });
                        onClose();
                      }}
                      title="Insert this picture directly onto the current slide"
                    >
                      <PlusCircle size={12} /> Add to Slide
                    </button>
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: '5px 8px', fontSize: 11.5 }}
                      onClick={() => void copyText(fullUrl, `url:${asset.name}`)}
                      title="Copy full image URL"
                    >
                      {isUrlCopied ? <Check size={12} /> : <LinkIcon size={12} />}
                      {isUrlCopied ? 'Copied!' : 'URL'}
                    </button>
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: '5px 8px', fontSize: 11.5 }}
                      onClick={() =>
                        void copyText(buildYamlSnippet(asset), `yaml:${asset.name}`)
                      }
                      title="Copy ready-to-paste YAML block reference"
                    >
                      {isYamlCopied ? <Check size={12} /> : <Copy size={12} />}
                      {isYamlCopied ? 'Copied!' : 'YAML'}
                    </button>
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: '5px 8px', fontSize: 11.5 }}
                      onClick={() => void handleDelete(asset.name)}
                      title="Delete from Azure Storage"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </aside>
    </div>
  );
}
