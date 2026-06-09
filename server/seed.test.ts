import { describe, it, expect } from 'bun:test';
import { SEED_DOCUMENTS } from './seed';

describe('SEED_DOCUMENTS', () => {
  it('should contain exactly 6 sample drawings', () => {
    expect(SEED_DOCUMENTS).toHaveLength(6);
  });

  it('should expose every entry as a version-1 Document with a non-empty palette and a string title', () => {
    for (const doc of SEED_DOCUMENTS) {
      expect(doc.version).toBe(1);
      expect(Array.isArray(doc.palette)).toBe(true);
      expect(doc.palette.length).toBeGreaterThan(0);
      expect(typeof doc.title).toBe('string');
      expect(doc.title.length).toBeGreaterThan(0);
      expect(doc.cols).toBeGreaterThan(0);
      expect(doc.rows).toBeGreaterThan(0);
    }
  });

  it('should include at least one drawing with painted (non-empty) cells', () => {
    const anyPainted = SEED_DOCUMENTS.some(doc => Object.keys(doc.cells).length > 0);
    expect(anyPainted).toBe(true);
  });

  it('should not carry the StoredDrawing wrapper fields (no id/updatedAt on the documents)', () => {
    for (const doc of SEED_DOCUMENTS) {
      expect((doc as Record<string, unknown>).id).toBeUndefined();
      expect((doc as Record<string, unknown>).updatedAt).toBeUndefined();
    }
  });
});
