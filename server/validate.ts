import { z } from 'zod';
import type { Document } from '../shared/types';

/** Thrown by validateDocument when the input does not match the Document schema. */
export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

const PaletteColorSchema = z.object({
  name: z.string(),
  rgb: z.string().regex(/^#[0-9a-f]{6}$/),
});

const DocumentSchema = z.object({
  version: z.literal(1),
  title: z.string(),
  cols: z.number().int().min(1).max(256),
  rows: z.number().int().min(1).max(256),
  palette: z.array(PaletteColorSchema),
  cells: z.record(z.string(), z.number().int()),
});

/** Build a single human-readable line from the zod issues. */
function formatIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.join('.');
      return path ? `${path}: ${issue.message}` : issue.message;
    })
    .join('; ');
}

/**
 * Validate an arbitrary parsed-JSON value against the Document schema.
 * Returns the value typed as Document on success; throws ValidationError otherwise.
 * This is the server's trust boundary for incoming POST/PUT payloads.
 */
export function validateDocument(input: unknown): Document {
  const result = DocumentSchema.safeParse(input);
  if (!result.success) {
    throw new ValidationError(formatIssues(result.error));
  }
  return result.data as Document;
}
