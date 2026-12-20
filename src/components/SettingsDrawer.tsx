import { Settings, X, Eye, EyeOff, Sparkles, Sliders } from 'lucide-react';
import { groupShortcuts } from '../engine/shortcuts';
import { DrawerPanel } from './DrawerPanel';

export interface UiSettings {
  showElementCopyButtons: boolean;
  showUniqueIds: boolean;
  showTopBar: boolean;
  showBottomHud: boolean;
  showPresenterCue: boolean;
  showOperatorTools: boolean;
  /** ux-reduced-motion: force short opacity fades even if the OS allows motion. */
  reducedMotion: boolean;
}

export const DEFAULT_UI_SETTINGS: UiSettings = {
  showElementCopyButtons: true,
  showUniqueIds: false,
  showTopBar: true,
  showBottomHud: true,
  showPresenterCue: true,
  showOperatorTools: true,
  reducedMotion: false,
};

export const AUDIENCE_STAGE_SETTINGS: UiSettings = {
  showElementCopyButtons: false,
  showUniqueIds: false,
  showTopBar: false,
  showBottomHud: false,
  showPresenterCue: false,
  showOperatorTools: false,
  reducedMotion: false,
};

interface SettingsDrawerProps {
  open: boolean;
  settings: UiSettings;
  onChange: (next: UiSettings) => void;
  onClose: () => void;
}

interface ToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  onToggle: (checked: boolean) => void;
}

function ToggleRow({ label, description, checked, onToggle }: ToggleRowProps) {
  return (
    <label className="setting-row">
      <div className="setting-copy">
        <span className="setting-label">{label}</span>
        <span className="setting-desc">{description}</span>
      </div>
      <input
        type="checkbox"
        className="setting-checkbox"
        checked={checked}
        onChange={(e) => onToggle(e.target.checked)}
      />
    </label>
  );
}

export function SettingsDrawer({
  open,
  settings,
  onChange,
  onClose,
}: SettingsDrawerProps) {
  if (!open) return null;

  const update = (key: keyof UiSettings, value: boolean) => {
    onChange({ ...settings, [key]: value });
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <DrawerPanel className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div className="drawer-title">
            <Settings size={18} color="#22d3ee" />
            ⚙️ Presentation & Stage Settings
          </div>
          <button type="button" className="btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="drawer-body">
          <div className="block-card" style={{ padding: 16 }}>
            <div className="block-heading">🎭 Quick Stage Presets</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onChange(AUDIENCE_STAGE_SETTINGS)}
              >
                <EyeOff size={14} /> 🎭 Audience Stage Mode (Hide All)
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => onChange(DEFAULT_UI_SETTINGS)}
              >
                <Eye size={14} /> 🛠️ Operator Mode (Show All)
              </button>
            </div>
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              💡 Tip: Even when everything is hidden, press <code>S</code> or{' '}
              <code>,</code> (or hover the bottom-right corner) anytime to reopen
              Settings.
            </p>
          </div>

          <div className="block-card" style={{ padding: 16 }}>
            <div className="block-heading">
              <Sliders size={12} style={{ marginRight: 6, verticalAlign: -2 }} />
              🎛️ Element & Operator Visibility
            </div>

            <div className="settings-list">
              <ToggleRow
                label="🐞 Debug: Show Unique Object IDs"
                description="Display clickable unique ID badges (slideId:blockId) on every slide object for instant feedback & debugging."
                checked={settings.showUniqueIds}
                onToggle={(v) => update('showUniqueIds', v)}
              />
              <ToggleRow
                label="📋 Element Copy & Location Buttons"
                description="Show per-block 'Location' and 'Copy JSON' buttons on each slide element."
                checked={settings.showElementCopyButtons}
                onToggle={(v) => update('showElementCopyButtons', v)}
              />
              <ToggleRow
                label="🏷️ Top Telemetry & Version Bar"
                description="Show KINETICDECK version, deck version, relative update age, FSM state, and clock."
                checked={settings.showTopBar}
                onToggle={(v) => update('showTopBar', v)}
              />
              <ToggleRow
                label="🎛️ Bottom Presenter HUD Bar"
                description="Show the bottom navigation bar (Prev / Next / Blackout / Reset)."
                checked={settings.showBottomHud}
                onToggle={(v) => update('showBottomHud', v)}
              />
              <ToggleRow
                label="💬 Presenter Cue & Pacing Budget"
                description="Show speaker cue notes and slide time budget inside the bottom HUD."
                checked={settings.showPresenterCue}
                onToggle={(v) => update('showPresenterCue', v)}
              />
              <ToggleRow
                label="🧰 Non-Audience Operator Tools"
                description="Show Q&A Buffer, Transcript Lab, and Schema Inspector buttons in the bottom bar."
                checked={settings.showOperatorTools}
                onToggle={(v) => update('showOperatorTools', v)}
              />
              <ToggleRow
                label="🧘 Reduce Motion"
                description="Replace slide transitions with short fades and skip decorative loops (also follows the OS setting)."
                checked={settings.reducedMotion}
                onToggle={(v) => update('reducedMotion', v)}
              />
            </div>
          </div>

          <div className="callout-card tone-info">
            <div
              className="callout-title"
              style={{ display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <Sparkles size={14} /> ⌨️ Keyboard Shortcuts Always Active
            </div>
            <p className="callout-body">
              Press <kbd>?</kbd> anytime for the full cheat-sheet.
            </p>
            {groupShortcuts().map(({ group, entries }) => (
              <div key={group} className="shortcut-settings-group">
                <div className="setting-label" style={{ marginTop: 8 }}>{group}</div>
                <ul className="shortcut-list">
                  {entries.map((entry) => (
                    <li key={`${entry.command}-${entry.label}`}>
                      <span className="shortcut-keys">
                        {entry.keys.map((k) => (
                          <kbd key={k}>{k}</kbd>
                        ))}
                      </span>
                      <span>{entry.label}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </DrawerPanel>
    </div>
  );
}
