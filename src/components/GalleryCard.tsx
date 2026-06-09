import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { DrawingMeta } from 'shared/types';
import { getDrawing } from '~/api/client';
import { renderThumbnail } from '~/render/thumbnail';
import './GalleryCard.css';

type Props = {
  meta: DrawingMeta;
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

/** Best-effort localStorage read; never throws. */
function readCache(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Best-effort localStorage write; never throws (quota/availability is non-fatal). */
function writeCache(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* cache is best-effort */
  }
}

export function GalleryCard({ meta, tilt = 0, onContextMenu }: Props) {
  const [thumb, setThumb] = useState<string | null>(null);
  const lpRef = useRef<number | null>(null);

  useEffect(() => {
    const cacheKey = `gcb:thumb:${meta.id}:${meta.updatedAt}`;
    const cached = readCache(cacheKey);
    if (cached) {
      setThumb(cached);
      return;
    }
    let cancelled = false;
    void (async () => {
      const sd = await getDrawing(meta.id);
      if (cancelled || !sd) return;
      const png = renderThumbnail(sd.doc, 240);
      if (png) {
        writeCache(cacheKey, png);
        setThumb(png);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [meta.id, meta.updatedAt]);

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
      to={`/d/${meta.id}`}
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
          <h3 className="card-title">{meta.title}</h3>
          <span className="card-time">{relativeTime(meta.updatedAt)}</span>
        </div>
        <span className="card-size eyebrow">{meta.cols} × {meta.rows}</span>
      </div>
    </Link>
  );
}
