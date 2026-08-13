// Dataset de ejemplo (anonimizado) para el prototipo.
// En producción esto vendría del backend / dataset real de la hackatón.
export const transaccionesIniciales = [
  { id: 4021, cliente: "Comercial Andina SAC", monto: 3120, tarifa: true, facturado: true, duplicado: false, cobrado: true, diasCobro: 14 },
  { id: 4022, cliente: "Distribuidora Norte EIRL", monto: 8450, tarifa: true, facturado: true, duplicado: false, cobrado: false, diasCobro: null },
  { id: 4023, cliente: "Grupo Vega SAC", monto: 1980, tarifa: false, facturado: true, duplicado: false, cobrado: false, diasCobro: null },
  { id: 4024, cliente: "Inversiones del Sur SA", monto: 6300, tarifa: true, facturado: false, duplicado: false, cobrado: false, diasCobro: null },
  { id: 4025, cliente: "Telecom Andes SRL", monto: -450, tarifa: true, facturado: true, duplicado: false, cobrado: false, diasCobro: null },
  { id: 4026, cliente: "Corporación Lima Norte", monto: 2200, tarifa: true, facturado: true, duplicado: true, cobrado: true, diasCobro: 26 },
  { id: 4027, cliente: "Servicios Pacífico EIRL", monto: 990, tarifa: true, facturado: true, duplicado: false, cobrado: true, diasCobro: 9 },
  { id: 4028, cliente: "Almacenes Rímac SA", monto: 5400, tarifa: true, facturado: true, duplicado: false, cobrado: true, diasCobro: 19 },
];

export const correosEjemplo = {
  promesa: "Buenas tardes, disculpe la demora en el pago. Le confirmo que haremos la transferencia la próxima semana sin falta, estamos a la espera de la liquidez.",
  reclamo: "Escribo para reportar que el monto facturado no corresponde a nuestro consumo real, hay un cobro indebido que necesitamos revisar antes de pagar.",
  confirmado: "Buen día, le adjunto el comprobante de la transferencia realizada ayer por el total de la factura pendiente. Quedamos atentos a la confirmación.",
  otro: "Hola, recibimos su correo, lo revisaremos internamente y les contactaremos apenas tengamos novedades por parte de administración.",
};

const keywords = {
  promesa: ["próxima semana", "pagaremos", "haremos el pago", "nos comprometemos", "a fin de mes", "pronto pago", "cancelaremos"],
  reclamo: ["no corresponde", "reclamo", "cobro indebido", "error en el monto", "disputa", "desacuerdo", "monto incorrecto"],
  confirmado: ["comprobante", "transferencia realizada", "pago realizado", "ya pagamos", "adjunto el voucher", "depósito efectuado"],
};

export const labels = {
  promesa: "Promesa de pago",
  reclamo: "Reclamo",
  confirmado: "Confirmado",
  otro: "Sin clasificar / silencio",
};

// Clasificador por palabras clave — FALLBACK determinista, no es IA.
// Se usa solo cuando no hay VITE_ANTHROPIC_API_KEY configurada, o si la
// llamada real a la IA (ver src/lib/aiClient.ts -> classifyEmailAI) falla
// por cualquier motivo (red, rate limit, etc). La UI etiqueta claramente
// cuál de las dos rutas se usó en cada clasificación (fuente: "ia" | "reglas").
export function classifyEmailKeywords(text) {
  const t = text.toLowerCase();
  let best = { cat: "otro", score: 0, hits: [] };
  for (const cat in keywords) {
    const hits = keywords[cat].filter((k) => t.includes(k));
    if (hits.length > best.score) best = { cat, score: hits.length, hits };
  }
  return best;
}

// Alias retrocompatible.
export const classifyEmail = classifyEmailKeywords;

// Simula al agente de facturación validando una transacción.
export function validateRow(r) {
  const issues = [];
  if (!r.tarifa) issues.push("Tarifa no aplicada — riesgo de cálculo");
  if (!r.facturado) issues.push("Servicio no facturado — fuga de ingreso");
  if (r.monto < 0) issues.push("Monto negativo — inconsistencia de cálculo");
  if (r.duplicado) issues.push("Posible registro duplicado");
  return issues;
}

export function fmt(n) {
  return "S/ " + n.toLocaleString("es-PE");
}
