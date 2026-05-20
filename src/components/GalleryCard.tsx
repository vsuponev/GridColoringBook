import { useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import type { Document } from 'shared/types';
import { renderThumbnail } from '~/render/thumbnail';
import './GalleryCard.css';

type Props = {
  id: string;
  doc: Document;
  updatedAt: number;
  /** Display rotation in degrees for hand-placed-paper feel. */
  tilt?: number;
  onContextMenu?: (e: React.MouseEvent | React.PointerEvent) => void;
};

function relativeTime(ms: number): string {
  const diff = Date.now() - ms;
  if (diff < 60_000) return 'just now';
  if (diff < 3_600_000) {
    const m = Math.floor(diff / 60_000);
    return `${m} minute${m === 1 ? '' : 's'} ago`;
  }
  if (diff < 86_400_000) {
    const h = Math.floor(diff / 3_600_000);
    return `${h} hour${h === 1 ? '' : 's'} ago`;
  }
  if (diff < 7 * 86_400_000) {
    const d = Math.floor(diff / 86_400_000);
    return `${d} day${d === 1 ? '' : 's'} ago`;
  }
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function GalleryCard({ id, doc, updatedAt, tilt = 0, onContextMenu }: Props) {
  const thumb = useMemo(() => renderThumbnail(doc, 240), [doc]);
  const lpRef = useRef<number | null>(null);

  const handlePointerDown: React.PointerEventHandler = (e) => {
    if (e.pointerType !== 'touch') return;
    if (lpRef.current != null) window.clearTimeout(lpRef.current);
    lpRef.current = window.setTimeout(() => {
      onContextMenu?.(e);
    }, 450);
  };
  const cancelLp = () => {
    if (lpRef.current != null) { window.clearTimeout(lpRef.current); lpRef.current = null; }
  };

  return (
    <Link
      to={`/d/${id}`}
      className="gallery-card"
      style={{ '--tilt': `${tilt}deg` } as React.CSSProperties}
      onContextMenu={(e) => { e.preventDefault(); onContextMenu?.(e); }}
      onPointerDown={handlePointerDown}
      onPointerUp={cancelLp}
      onPointerLeave={cancelLp}
      onPointerCancel={cancelLp}
    >
      <div className="card-paper">
        <div className="card-thumb">
          {thumb && <img src={thumb} alt="" aria-hidden />}
        </div>
        <div className="card-meta">
          <h3 className="card-title">{doc.title}</h3>
          <span className="card-time">{relativeTime(updatedAt)}</span>
        </div>
        <span className="card-size eyebrow">{doc.cols} × {doc.rows}</span>
      </div>
    </Link>
  );
}
