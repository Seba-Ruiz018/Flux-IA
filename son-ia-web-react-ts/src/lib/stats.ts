// ---------------------------------------------------------------------------
// Utilidades estadísticas mínimas para el agente de Predicción.
// Sin dependencias externas: regresión lineal simple (mínimos cuadrados) y
// bucketing por semana ISO, que es todo lo que necesitan las proyecciones
// de cobro / cartera vencida / DSO.
// ---------------------------------------------------------------------------

export interface LinearModel {
  slope: number;
  intercept: number;
  predict: (x: number) => number;
  r2: number;
}

/** Regresión lineal simple y = slope*x + intercept, con R² para reportar confianza. */
export function linearRegression(points: { x: number; y: number }[]): LinearModel {
  const n = points.length;
  if (n === 0) {
    return { slope: 0, intercept: 0, predict: () => 0, r2: 0 };
  }
  if (n === 1) {
    const y0 = points[0].y;
    return { slope: 0, intercept: y0, predict: () => y0, r2: 0 };
  }

  const sumX = points.reduce((a, p) => a + p.x, 0);
  const sumY = points.reduce((a, p) => a + p.y, 0);
  const meanX = sumX / n;
  const meanY = sumY / n;

  let num = 0;
  let den = 0;
  for (const p of points) {
    num += (p.x - meanX) * (p.y - meanY);
    den += (p.x - meanX) ** 2;
  }
  const slope = den === 0 ? 0 : num / den;
  const intercept = meanY - slope * meanX;
  const predict = (x: number) => slope * x + intercept;

  let ssRes = 0;
  let ssTot = 0;
  for (const p of points) {
    ssRes += (p.y - predict(p.x)) ** 2;
    ssTot += (p.y - meanY) ** 2;
  }
  const r2 = ssTot === 0 ? 1 : Math.max(0, 1 - ssRes / ssTot);

  return { slope, intercept, predict, r2 };
}

/** Lunes de la semana ISO de una fecha, como clave "YYYY-MM-DD" ordenable. */
export function isoWeekStart(date: Date): string {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = (d.getDay() + 6) % 7; // 0 = lunes
  d.setDate(d.getDate() - day);
  return d.toISOString().slice(0, 10);
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

export function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}
