/**
 * Tiny RFC-4180-ish CSV parser shared by the browser app and the Node build script.
 * Handles quoted fields, escaped quotes (""), commas and newlines inside quotes,
 * CRLF line endings and a leading UTF-8 BOM.
 */

/**
 * Parse CSV text into an array of rows (arrays of strings).
 * @param {string} text
 * @returns {string[][]}
 */
export function parseCSV(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const n = text.length;

  for (let i = 0; i < n; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
      continue;
    }
    if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else {
      field += c;
    }
  }
  if (field !== '' || row.length) {
    row.push(field);
    if (row.length > 1 || row[0] !== '') rows.push(row);
  }
  return rows;
}

/**
 * Parse CSV text into objects keyed by the header row.
 * @param {string} text
 * @returns {{ headers: string[], records: Record<string,string>[] }}
 */
export function parseCSVObjects(text) {
  const rows = parseCSV(text);
  if (!rows.length) return { headers: [], records: [] };
  const headers = rows[0].map((h) => h.trim());
  const records = [];
  for (let r = 1; r < rows.length; r++) {
    const obj = {};
    const row = rows[r];
    for (let c = 0; c < headers.length; c++) obj[headers[c]] = row[c] ?? '';
    records.push(obj);
  }
  return { headers, records };
}

/** Lower-case, strip everything except letters/digits — used for tolerant header/mechanic matching. */
export function normKey(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Read a field from a record using several possible header names (case/punctuation-insensitive). */
export function pick(record, ...names) {
  const wanted = names.map(normKey);
  for (const key of Object.keys(record)) {
    if (wanted.includes(normKey(key))) return record[key];
  }
  return undefined;
}

/** Parse a number; returns NaN-safe fallback. */
export function num(v, fallback = 0) {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
}
