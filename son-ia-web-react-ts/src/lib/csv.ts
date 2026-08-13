// ---------------------------------------------------------------------------
// Parser CSV genérico para los extractos B2B: delimitados por "|", CRLF,
// y con encoding mixto entre archivos (001 y 002 vienen en ISO-8859-1,
// el resto en ASCII puro). Se decodifica todo como ISO-8859-1 (Latin-1):
// es un superset seguro para ASCII y reproduce correctamente las tildes
// de los archivos latinos (ej. "Dúo") sin depender de detección de encoding.
// ---------------------------------------------------------------------------

export interface ParsedCsv {
  headers: string[];
  rows: Record<string, string>[];
}

const DELIMITER = "|";

export function parseDelimitedText(text: string): ParsedCsv {
  const lines = text.split(/\r\n|\n|\r/).filter((l) => l.length > 0);
  if (lines.length === 0) return { headers: [], rows: [] };

  const headers = lines[0].split(DELIMITER).map((h) => h.trim());
  const rows: Record<string, string>[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cells = lines[i].split(DELIMITER);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = (cells[idx] ?? "").trim();
    });
    rows.push(row);
  }

  return { headers, rows };
}

/**
 * Lee un File del navegador decodificándolo como ISO-8859-1, para que los
 * archivos con tildes (planta fija/móvil) no salgan con caracteres corruptos
 * y sin necesidad de detectar el encoding real de cada archivo.
 */
export async function readFileAsLatin1(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  return new TextDecoder("iso-8859-1").decode(buffer);
}

export async function parseCsvFile(file: File): Promise<ParsedCsv> {
  const text = await readFileAsLatin1(file);
  return parseDelimitedText(text);
}

// --- Coerción de tipos --------------------------------------------------------

export function toNumber(v: string | undefined | null): number {
  if (v == null || v === "") return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function toIntOrNull(v: string | undefined | null): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

/**
 * Parsea fechas en los 3 formatos presentes en los extractos:
 *  - "YYYYMMDD"              (FECHA_EMISION en facturas / notas de crédito)
 *  - "YYYY-MM-DD" o con hora "YYYY-MM-DD HH:MM:SS"  (FECHA_VTO, FECHA_PAGO, FECHAALTA)
 *  - "DD/MM/YYYY"            (FECHA_ALTA en planta móvil)
 * Devuelve null si el valor está vacío o no matchea ningún formato conocido.
 */
export function parseFlexibleDate(v: string | undefined | null): Date | null {
  if (!v) return null;
  const s = v.trim();
  if (!s) return null;

  // YYYYMMDD (8 dígitos exactos)
  if (/^\d{8}$/.test(s)) {
    const year = Number(s.slice(0, 4));
    const month = Number(s.slice(4, 6));
    const day = Number(s.slice(6, 8));
    return new Date(year, month - 1, day);
  }

  // DD/MM/YYYY
  const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmy) {
    const [, d, m, y] = dmy;
    return new Date(Number(y), Number(m) - 1, Number(d));
  }

  // YYYY-MM-DD (opcionalmente con hora, ej. "2026-06-03 00:00:00")
  const ymd = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (ymd) {
    const [, y, m, d] = ymd;
    return new Date(Number(y), Number(m) - 1, Number(d));
  }

  const fallback = new Date(s);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

export function daysBetween(a: Date, b: Date): number {
  const MS_PER_DAY = 1000 * 60 * 60 * 24;
  return Math.round((b.getTime() - a.getTime()) / MS_PER_DAY);
}
