import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { Document, PaletteColor } from 'shared/types';
import { GridCanvas } from '~/components/GridCanvas';
import { PalettePanel } from '~/components/PalettePanel';
import { StatusBar } from '~/components/StatusBar';
import { Toolbar, type Tool } from '~/components/Toolbar';
import { NewDialog } from '~/components/NewDialog';
import { ResizeDialog } from '~/components/ResizeDialog';
import { ColorEditDialog } from '~/components/ColorEditDialog';
import {
  appendPaletteColor,
  emptyDocument,
  floodFillChanges,
  removePaletteColor,
  resize,
  setCells,
  setPaletteColor,
} from '~/model/document';
import { parseCellKey } from '~/model/coords';
import { friendlyName } from '~/model/friendly-names';
import { serialize } from '~/model/gcp';
import { useUndoStack } from '~/hooks/useUndoStack';
import { createDrawing, getDrawing, renameDrawing, saveDrawing } from '~/state/store';
import './Editor.css';

const TOOL_HINTS: Record<Tool, string> = {
  paint: 'click and drag to paint',
  erase: 'click to clear cells · long-press also erases',
  bucket: 'click to flood fill',
  eyedropper: 'click a cell to pick its color',
};

export function Editor() {
  const { id = '' } = useParams();
  const navigate = useNavigate();

  // Hydrate document from store
  const initial = useMemo<Document>(() => {
    const d = getDrawing(id);
    if (d) return d.doc;
    return emptyDocument(14, 15, 'Untitled');
  }, [id]);

  const { value: doc, set: setDoc, replace, undo, redo, reset, canUndo, canRedo } = useUndoStack<Document>(initial);
  const [tool, setTool] = useState<Tool>('paint');
  const [activeIdx, setActiveIdx] = useState(5); // red by default
  const [hover, setHover] = useState<{ col: number; row: number } | null>(null);
  const [showResize, setShowResize] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [colorEdit, setColorEdit] = useState<{ mode: 'add' | 'edit'; idx?: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const strokeBoundaryRef = useRef(false);

  // Auto-save with light debounce
  const saveTimerRef = useRef<number | null>(null);
  useEffect(() => {
    if (!id) return;
    if (saveTimerRef.current != null) window.clearTimeout(saveTimerRef.current);
    setSaving(true);
    saveTimerRef.current = window.setTimeout(() => {
      saveDrawing(id, doc);
      setSaving(false);
    }, 600);
    return () => { if (saveTimerRef.current != null) window.clearTimeout(saveTimerRef.current); };
  }, [id, doc]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const meta = e.ctrlKey || e.metaKey;
      if (meta && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return; }
      if (meta && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault(); redo(); return;
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      switch (e.key.toLowerCase()) {
        case 'b': setTool('paint'); break;
        case 'e': setTool('erase'); break;
        case 'g': setTool('bucket'); break;
        case 'i': setTool('eyedropper'); break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  const onStrokeStart = useCallback(() => {
    strokeBoundaryRef.current = true;
  }, []);
  const onStrokeEnd = useCallback(() => {
    strokeBoundaryRef.current = false;
  }, []);

  const handleApply = useCallback(
    (changes: Array<{ col: number; row: number; idx: number | null }>) => {
      if (strokeBoundaryRef.current) {
        // First commit of a new stroke: push to undo stack
        setDoc((d) => setCells(d, changes));
        strokeBoundaryRef.current = false;
      } else {
        // Continuation of the same stroke: replace top of stack
        replace((d) => setCells(d, changes));
      }
    },
    [setDoc, replace],
  );

  const handleBucket = useCallback(
    (col: number, row: number) => {
      const changes = floodFillChanges(doc, col, row, activeIdx);
      if (changes.length === 0) return;
      setDoc((d) => setCells(d, changes));
    },
    [doc, activeIdx, setDoc],
  );

  const onRename = useCallback((title: string) => {
    setDoc((d) => ({ ...d, title }));
    if (id) renameDrawing(id, title);
  }, [setDoc, id]);

  const willDiscard = useCallback(
    (cols: number, rows: number) => {
      let n = 0;
      for (const k of Object.keys(doc.cells)) {
        const { col, row } = parseCellKey(k);
        if (col >= cols || row >= rows) n++;
      }
      return n;
    },
    [doc],
  );

  const onAddColor = (c: PaletteColor) => {
    setDoc((d) => appendPaletteColor(d, c));
    setColorEdit(null);
  };
  const onEditColor = (i: number, c: PaletteColor) => {
    setDoc((d) => setPaletteColor(d, i, c));
    setColorEdit(null);
  };
  const onRemoveColor = (i: number) => {
    setDoc((d) => removePaletteColor(d, i));
    if (activeIdx >= doc.palette.length - 1) setActiveIdx(Math.max(0, activeIdx - 1));
    setColorEdit(null);
  };

  const onExportGcp = () => {
    const blob = new Blob([serialize(doc)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${doc.title || 'drawing'}.gcp`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const onExportPng = () => {
    // Render a clean snapshot (no headers)
    const cell = 24;
    const canvas = document.createElement('canvas');
    canvas.width = doc.cols * cell;
    canvas.height = doc.rows * cell;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FAF4E4';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (const k of Object.keys(doc.cells)) {
      const [c, r] = k.split(',').map(Number);
      const color = doc.palette[doc.cells[k]];
      if (!color) continue;
      ctx.fillStyle = color.rgb;
      ctx.fillRect(c * cell, r * cell, cell, cell);
    }
    canvas.toBlob((b) => {
      if (!b) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = `${doc.title || 'drawing'}.png`;
      a.click();
      URL.revokeObjectURL(a.href);
    }, 'image/png');
  };

  const onNew = (cols: number, rows: number, title: string) => {
    const next = emptyDocument(cols, rows, title);
    const newId = createDrawing(next);
    setShowNew(false);
    navigate(`/d/${newId}`);
    reset(next);
  };

  return (
    <div className="editor-shell">
      <Toolbar
        tool={tool}
        onTool={setTool}
        onUndo={undo}
        onRedo={redo}
        canUndo={canUndo}
        canRedo={canRedo}
        title={doc.title}
        onRename={onRename}
        onResize={() => setShowResize(true)}
        onPrint={() => navigate(`/d/${id || 'preview'}/print`)}
        onExportPdf={() => navigate(`/d/${id || 'preview'}/print?pdf=1`)}
        onExportPng={onExportPng}
        onExportGcp={onExportGcp}
        onSave={() => { if (id) { saveDrawing(id, doc); }}}
        onNew={() => setShowNew(true)}
        saving={saving}
      />

      <div className="editor-body">
        <GridCanvas
          doc={doc}
          tool={tool}
          activeIdx={activeIdx}
          onApply={handleApply}
          onPickColor={(i) => { setActiveIdx(i); setTool('paint'); }}
          onBucketFill={handleBucket}
          onHoverChange={setHover}
          onStrokeStart={onStrokeStart}
          onStrokeEnd={onStrokeEnd}
        />
        <PalettePanel
          palette={doc.palette}
          activeIdx={activeIdx}
          onPick={(i) => setActiveIdx(i)}
          onEdit={(i) => setColorEdit({ mode: 'edit', idx: i })}
          onAdd={() => setColorEdit({ mode: 'add' })}
        />
      </div>

      <StatusBar
        hover={hover}
        title={doc.title}
        cols={doc.cols}
        rows={doc.rows}
        toolHint={`${friendlyName(doc.palette[activeIdx]?.name ?? '')} · ${TOOL_HINTS[tool]}`}
      />

      {showResize && (
        <ResizeDialog
          currentCols={doc.cols}
          currentRows={doc.rows}
          willDiscardCells={willDiscard}
          onResize={(cols, rows) => { setDoc((d) => resize(d, cols, rows)); setShowResize(false); }}
          onClose={() => setShowResize(false)}
        />
      )}

      {showNew && (
        <NewDialog
          defaultCols={doc.cols}
          defaultRows={doc.rows}
          onCreate={onNew}
          onClose={() => setShowNew(false)}
        />
      )}

      {colorEdit && (
        <ColorEditDialog
          mode={colorEdit.mode}
          initial={colorEdit.mode === 'edit' && colorEdit.idx != null ? doc.palette[colorEdit.idx] : undefined}
          onSave={(c) => {
            if (colorEdit.mode === 'add') onAddColor(c);
            else onEditColor(colorEdit.idx!, c);
          }}
          onRemove={colorEdit.mode === 'edit' && colorEdit.idx != null
            ? () => onRemoveColor(colorEdit.idx!)
            : undefined}
          onClose={() => setColorEdit(null)}
        />
      )}
    </div>
  );
}
