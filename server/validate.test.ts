import { describe, it, expect } from 'bun:test';
import type { Document } from '../shared/types';
import { validateDocument, ValidationError } from './validate';

/** Minimal valid-Document factory; override individual fields per test. */
function makeDoc(overrides: Partial<Document> = {}): Document {
  return {
    version: 1,
    title: 'Test',
    cols: 4,
    rows: 4,
    palette: [
      { name: 'black', rgb: '#000000' },
      { name: 'red', rgb: '#ff0000' },
    ],
    cells: { '0,0': 0, '1,2': 1 },
    ...overrides,
  };
}

describe('validateDocument', () => {
  it('should return the value typed as Document when input is valid', () => {
    const doc = makeDoc();
    const result = validateDocument(doc);
    expect(result).toEqual(doc);
    expect(result.version).toBe(1);
  });

  it('should accept an empty cells map and an empty title', () => {
    const doc = makeDoc({ cells: {}, title: '' });
    expect(validateDocument(doc)).toEqual(doc);
  });

  it('should throw ValidationError when version is missing', () => {
    const bad = makeDoc();
    delete (bad as Partial<Document>).version;
    expect(() => validateDocument(bad)).toThrow(ValidationError);
  });

  it('should throw ValidationError when version is not 1', () => {
    const bad = { ...makeDoc(), version: 2 };
    expect(() => validateDocument(bad)).toThrow(ValidationError);
  });

  it('should throw ValidationError when a palette rgb is not #rrggbb', () => {
    const bad = makeDoc({ palette: [{ name: 'bad', rgb: 'red' }] });
    expect(() => validateDocument(bad)).toThrow(ValidationError);
  });

  it('should throw ValidationError when an rgb uses uppercase hex', () => {
    const bad = makeDoc({ palette: [{ name: 'up', rgb: '#FF0000' }] });
    expect(() => validateDocument(bad)).toThrow(ValidationError);
  });

  it('should throw ValidationError when cols is negative', () => {
    const bad = makeDoc({ cols: -1 });
    expect(() => validateDocument(bad)).toThrow(ValidationError);
  });

  it('should throw ValidationError when cols exceeds 256', () => {
    const bad = makeDoc({ cols: 257 });
    expect(() => validateDocument(bad)).toThrow(ValidationError);
  });

  it('should throw ValidationError when a cell value is not an integer', () => {
    const bad = makeDoc({ cells: { '0,0': 1.5 } as Document['cells'] });
    expect(() => validateDocument(bad)).toThrow(ValidationError);
  });

  it('should throw ValidationError when input is not an object', () => {
    expect(() => validateDocument(null)).toThrow(ValidationError);
    expect(() => validateDocument('nope')).toThrow(ValidationError);
  });

  it('should produce a non-empty human-readable message on failure', () => {
    let caught: unknown;
    try {
      validateDocument({ ...makeDoc(), version: 2 });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(ValidationError);
    expect((caught as Error).message.length).toBeGreaterThan(0);
    expect((caught as Error).name).toBe('ValidationError');
  });
});
