import { INITIAL_STORE_STATE } from '../data/seed';
import { StoreState } from '../types';

const STORAGE_KEY = 'smart_store_ai_mvp_v1';

export function loadStoreState(): StoreState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_STORE_STATE;
    const parsed = JSON.parse(raw) as StoreState;
    if (!parsed || !Array.isArray(parsed.products) || !Array.isArray(parsed.conversations)) {
      return INITIAL_STORE_STATE;
    }
    return parsed;
  } catch {
    return INITIAL_STORE_STATE;
  }
}

export function saveStoreState(state: StoreState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors safely in preview mode
  }
}

export function resetStoreState(): StoreState {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
  return INITIAL_STORE_STATE;
}

function escapeCsvCell(value: unknown): string {
  let str = String(value ?? '');
  // Prevent CSV formula injection in Excel / Google Sheets
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * One-way CSV export compatible with Google Sheets reporting worksheets.
 */
export function downloadCsv(filename: string, headers: string[], rows: Array<Array<unknown>>): void {
  const bom = '\uFEFF'; // Preserve Thai UTF-8 characters when opened in Excel/Sheets
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([bom + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
