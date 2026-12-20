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
  Pencil,
  ClipboardPaste,
} from 'lucide-react';
import type { VisualBlock } from '../schema/presentationSchema';
import { DrawerPanel } from './DrawerPanel';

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
  const [editingName, setEditingName] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [renaming, setRenaming] = useState(false);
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

  const uploadBlobOrFile = useCallback(async (file: Blob, suggestedName: string) => {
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
        reader.onerror = () => reject(new Error('Failed to read image data'));
        reader.readAsDataURL(file);
      });

      const res = await fetch('/api/media/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: suggestedName,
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
        // Automatically open inline rename so the user can name the uploaded picture immediately!
        setEditingName(data.item.name);
        setRenameDraft(data.item.name);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }, []);

  // Support Ctrl+V / Cmd+V pasting screenshots directly while the drawer is open
  useEffect(() => {
    if (!open) return;

    const handlePaste = (event: ClipboardEvent) => {
      const clipItems = event.clipboardData?.items;
      if (!clipItems) return;

      for (const clipItem of Array.from(clipItems)) {
        if (clipItem.type.startsWith('image/')) {
          const file = clipItem.getAsFile();
          if (file) {
            event.preventDefault();
            const ext = file.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
            const defaultName =
              file.name && file.name !== 'image.png'
                ? file.name
                : `clipboard-image.${ext}`;
            void uploadBlobOrFile(file, defaultName);
            return;
          }
        }
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [open, uploadBlobOrFile]);

  const handlePasteFromClipboardButton = async () => {
    setError(null);
    if (!navigator.clipboard?.read) {
      setError('Press Cmd+V / Ctrl+V anywhere in this drawer to paste your clipboard image!');
      return;
    }
    try {
      const clipboardItems = await navigator.clipboard.read();
      for (const clipItem of clipboardItems) {
        const imageType = clipItem.types.find((t) => t.startsWith('image/'));
        if (imageType) {
          const blob = await clipItem.getType(imageType);
          const ext = imageType.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
          await uploadBlobOrFile(blob, `clipboard-image.${ext}`);
          return;
        }
      }
      setError('No image found in clipboard. Copy or screenshot an image first, then try again!');
    } catch {
      setError('Clipboard read permission denied — just press Cmd+V / Ctrl+V directly while this drawer is open!');
    }
  };

  const handleRenameSubmit = async (oldName: string) => {
    const trimmed = renameDraft.trim();
    if (!trimmed || renaming) return;
    setRenaming(true);
    setError(null);
    try {
      const res = await fetch('/api/media/rename', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ oldName, newName: trimmed }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        item?: MediaAsset;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.item) {
        setError(data.error || `Rename failed (HTTP ${res.status})`);
      } else {
        setItems((prev) =>
          prev.map((i) => (i.name === oldName ? data.item! : i)),
        );
        setEditingName(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRenaming(false);
    }
  };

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
    return `- id: ${cleanId}
  type: image
  src: "${asset.url}"
  alt: "${asset.name}"
  caption: "📸 ${asset.name}"
  maxHeightPx: 420`;
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <DrawerPanel className="drawer-panel" onClick={(e) => e.stopPropagation()}>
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
            <div className="block-heading">☁️ Upload or Paste Picture (Azure Blob Storage)</div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void uploadBlobOrFile(file, file.name);
              }}
            />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                className="btn btn-primary"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={15} />
                {uploading ? 'Uploading...' : '📤 Upload File'}
              </button>
              <button
                type="button"
                className="btn btn-amber"
                disabled={uploading}
                onClick={() => void handlePasteFromClipboardButton()}
                title="Paste an image directly from your clipboard (or press Cmd+V / Ctrl+V)"
              >
                <ClipboardPaste size={15} /> 📋 Paste from Clipboard
              </button>
            </div>
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              💡 Tip: Press <code>Cmd+V</code> / <code>Ctrl+V</code> anywhere in
              this drawer to upload a screenshot directly from your clipboard!
              After upload, you can immediately rename it and copy its URL or YAML.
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
              No pictures uploaded yet. Upload a file or press Cmd+V to paste from clipboard! 📸
            </div>
          )}

          <div className="media-grid">
            {items.map((asset) => {
              const azureUrl = asset.url;
              const isUrlCopied = copiedKey === `url:${asset.name}`;
              const isYamlCopied = copiedKey === `yaml:${asset.name}`;
              const isEditing = editingName === asset.name;

              return (
                <div key={asset.name} className="media-card">
                  <img
                    src={asset.url}
                    alt={asset.name}
                    className="media-thumb"
                    loading="lazy"
                  />

                  {isEditing ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleRenameSubmit(asset.name);
                      }}
                      style={{ display: 'flex', gap: 6, alignItems: 'center' }}
                    >
                      <input
                        className="text-input"
                        style={{ padding: '6px 10px', fontSize: 12 }}
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        placeholder="new-image-name.png"
                        autoFocus
                      />
                      <button
                        type="submit"
                        className="btn btn-primary"
                        style={{ padding: '6px 10px', fontSize: 11.5 }}
                        disabled={renaming || !renameDraft.trim()}
                      >
                        {renaming ? '...' : 'Save'}
                      </button>
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: '6px 8px', fontSize: 11.5 }}
                        onClick={() => setEditingName(null)}
                      >
                        <X size={12} />
                      </button>
                    </form>
                  ) : (
                    <div className="media-meta">
                      <span className="media-name" title={asset.name}>
                        {asset.name}
                      </span>
                      <span className="media-size">{formatBytes(asset.size)}</span>
                    </div>
                  )}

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
                          align: 'center',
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
                      onClick={() => {
                        setEditingName(asset.name);
                        setRenameDraft(asset.name);
                      }}
                      title="Rename this image in Azure Blob Storage"
                    >
                      <Pencil size={12} /> Rename
                    </button>
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: '5px 8px', fontSize: 11.5 }}
                      onClick={() => void copyText(azureUrl, `url:${asset.name}`)}
                      title="Copy direct Azure Blob Storage URL"
                    >
                      {isUrlCopied ? <Check size={12} /> : <LinkIcon size={12} />}
                      {isUrlCopied ? 'Copied!' : 'Copy Azure URL'}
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
                      {isYamlCopied ? 'Copied!' : 'Copy YAML'}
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
      </DrawerPanel>
    </div>
  );
}
