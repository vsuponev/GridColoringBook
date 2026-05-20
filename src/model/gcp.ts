import type { Document } from 'shared/types';

export function serialize(doc: Document): string {
  return JSON.stringify(doc, null, 2);
}

export function parse(input: string): Document {
  const obj = JSON.parse(input);
  if (typeof obj !== 'object' || obj === null) throw new Error('Not a .gcp object');
  if (obj.version !== 1) throw new Error(`Unsupported .gcp version ${obj.version}`);
  return obj as Document;
}
