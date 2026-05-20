import { useState } from 'react';
import { Link } from 'react-router-dom';
import './Toolbar.css';

export type Tool = 'paint' | 'erase' | 'bucket' | 'eyedropper';

type Props = {
  tool: Tool;
  onTool: (t: Tool) => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  title: string;
  onRename: (next: string) => void;
  onResize: () => void;
  onPrint: () => void;
  onExportPdf: () => void;
  onExportPng: () => void;
  onExportGcp: () => void;
  onSave: () => void;
  onNew: () => void;
  saving?: boolean;
};

const TOOLS: { id: Tool; emoji: string; label: string; hint: string }[] = [
  { id: 'paint',      emoji: '🖌', label: 'Paint',      hint: 'B' },
  { id: 'erase',      emoji: '🧽', label: 'Erase',      hint: 'E' },
  { id: 'bucket',     emoji: '🪣', label: 'Bucket',     hint: 'G' },
  { id: 'eyedropper', emoji: '💧', label: 'Eyedropper', hint: 'I' },
];

export function Toolbar(props: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(props.title);

  return (
    <header className="toolbar" role="toolbar" aria-label="Editor tools">
      <div className="toolbar-left">
        <Link to="/" className="toolbar-back" aria-label="Back to gallery">
          <span aria-hidden>←</span>
          <span className="toolbar-back-label">Gallery</span>
        </Link>

        <div className="toolbar-divider" role="separator" />

        <div className="toolbar-group" role="group" aria-label="Drawing tools">
          {TOOLS.map(t => (
            <button
              key={t.id}
              type="button"
              className={`tool-btn${props.tool === t.id ? ' is-active' : ''}`}
              aria-pressed={props.tool === t.id}
              aria-label={t.label}
              title={`${t.label}  ·  ${t.hint}`}
              onClick={() => props.onTool(t.id)}
            >
              <span className="tool-emoji" aria-hidden>{t.emoji}</span>
            </button>
          ))}
        </div>

        <div className="toolbar-divider" role="separator" />

        <div className="toolbar-group" role="group" aria-label="History">
          <button
            type="button"
            className="tool-btn"
            disabled={!props.canUndo}
            onClick={props.onUndo}
            title="Undo  ·  Ctrl+Z"
            aria-label="Undo"
          >
            <span className="tool-emoji" aria-hidden>⟲</span>
          </button>
          <button
            type="button"
            className="tool-btn"
            disabled={!props.canRedo}
            onClick={props.onRedo}
            title="Redo  ·  Ctrl+Y"
            aria-label="Redo"
          >
            <span className="tool-emoji" aria-hidden>⟳</span>
          </button>
        </div>

        <div className="toolbar-divider" role="separator" />

        <div className="toolbar-group" role="group" aria-label="Output">
          <button
            type="button"
            className="tool-btn"
            onClick={props.onPrint}
            title="Print worksheet"
            aria-label="Print worksheet"
          >
            <span className="tool-emoji" aria-hidden>🖨</span>
          </button>
          <button
            type="button"
            className="tool-btn"
            onClick={props.onExportPdf}
            title="Export PDF"
            aria-label="Export PDF"
          >
            <span className="tool-emoji" aria-hidden>📄</span>
          </button>
        </div>
      </div>

      <div className="toolbar-center">
        {editingTitle ? (
          <input
            autoFocus
            className="title-input"
            value={draftTitle}
            onChange={e => setDraftTitle(e.target.value)}
            onBlur={() => {
              setEditingTitle(false);
              if (draftTitle.trim()) props.onRename(draftTitle.trim());
              else setDraftTitle(props.title);
            }}
            onKeyDown={e => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              if (e.key === 'Escape') { setDraftTitle(props.title); setEditingTitle(false); }
            }}
          />
        ) : (
          <button
            type="button"
            className="title-button"
            onClick={() => { setDraftTitle(props.title); setEditingTitle(true); }}
            title="Rename"
          >
            <h1 className="toolbar-title">{props.title}</h1>
          </button>
        )}
        {props.saving && <span className="saving-pill">saving…</span>}
      </div>

      <div className="toolbar-right">
        <button
          type="button"
          className="tool-btn menu-btn"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(v => !v)}
          onBlur={() => setTimeout(() => setMenuOpen(false), 160)}
          title="More"
        >
          <span className="tool-emoji" aria-hidden>☰</span>
        </button>
        {menuOpen && (
          <div className="dropdown" role="menu" onMouseDown={e => e.preventDefault()}>
            <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); props.onSave(); }}>
              <span>Save</span><kbd>⌘S</kbd>
            </button>
            <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); props.onNew(); }}>
              <span>New drawing…</span>
            </button>
            <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); props.onResize(); }}>
              <span>Resize grid…</span>
            </button>
            <div className="dropdown-sep" />
            <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); props.onExportPng(); }}>
              <span>Export PNG</span>
            </button>
            <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); props.onExportGcp(); }}>
              <span>Export .gcp</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
