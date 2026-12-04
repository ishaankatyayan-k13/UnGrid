import type { CellRecord } from './sparseSheet';

/** Parses user-typed cell text into a CellRecord, or null if empty (frees tile memory). */
export function parseCellInput(raw: string, existingColor?: string): CellRecord | null {
  if (raw === '') return null;
  if (raw.startsWith('=')) {
    return {
      value: raw,
      formula: raw,
      ...(existingColor ? { color: existingColor } : {})
    };
  }
  const trimmed = raw.trim();
  if (trimmed.toUpperCase() === 'TRUE') {
    return { value: true, ...(existingColor ? { color: existingColor } : {}) };
  }
  if (trimmed.toUpperCase() === 'FALSE') {
    return { value: false, ...(existingColor ? { color: existingColor } : {}) };
  }
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    if (Number.isFinite(num)) {
      return { value: num, ...(existingColor ? { color: existingColor } : {}) };
    }
  }
  return {
    value: raw,
    ...(existingColor ? { color: existingColor } : {})
  };
}
