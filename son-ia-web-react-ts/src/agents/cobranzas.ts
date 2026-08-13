import { daysBetween } from "../lib/csv";
import type {
  CobranzasAlert,
  CobranzasResult,
  EstadoFactura,
  Factura,
  FacturaConEstado,
  MotivoNCEstimado,
  NotaCreditoClasificada,
  RawDataset,
} from "../lib/types";

const DIAS_TOLERANCIA_ANOMALIA = -3; // pago registrado más de 3 días antes de la emisión = anomalía a revisar
// Umbral para la heurística de motivo de NC: si se emitió dentro de esta
// ventana desde la factura original, es compatible con una corrección
// operativa rápida (refacturación por error); más allá, es más compatible
// con un ajuste comercial u otro motivo. Es un proxy, no un dato certero
// (el extracto no trae campo "motivo" — ver types.ts).
const DIAS_VENTANA_ERROR_OPERATIVO = 10;

/**
 * Agente de Cobranzas.
 * Concilia pagos y notas de crédito contra facturas (agrupando por
 * NRO_DOC_FISCAL / FACTURA_AFECTADA, ya que una factura puede tener más de
 * un pago parcial — se confirmó sobre datos reales: 169 casos).
 * Reglas:
 *  - saldoPendiente = total factura - pagos acumulados - notas de crédito
 *  - estado: pagada (saldo <= 0) / parcial (con pago pero saldo > 0) /
 *    vencida (fecha de vencimiento pasada y saldo > 0) / pendiente (resto)
 *  - diasCobro: solo para facturas pagadas, días entre emisión y último pago
 *  - pago_huerfano: pago cuyo FACTURA_AFECTADA no matchea ninguna factura
 *    del extracto (se confirmó: ~2.1% de los pagos reales)
 */
export function runCobranzasAgent(dataset: RawDataset, hoy: Date = new Date()): CobranzasResult {
  const alerts: CobranzasAlert[] = [];

  const pagosPorFactura = new Map<string, { total: number; ultimaFecha: Date }>();
  const facturasIndex = new Set(dataset.facturas.map((f) => f.nroDocFiscal));
  const pagosHuerfanos: RawDataset["pagos"] = [];

  for (const p of dataset.pagos) {
    if (!facturasIndex.has(p.facturaAfectada)) {
      pagosHuerfanos.push(p);
      alerts.push({
        type: "pago_huerfano",
        razonSocial: p.razonSocial,
        message: `Pago de ${p.razonSocial} referencia la factura ${p.facturaAfectada}, no encontrada en el extracto`,
      });
      continue;
    }
    const acc = pagosPorFactura.get(p.facturaAfectada) ?? { total: 0, ultimaFecha: p.fechaPago };
    acc.total += p.montoPagado;
    if (p.fechaPago > acc.ultimaFecha) acc.ultimaFecha = p.fechaPago;
    pagosPorFactura.set(p.facturaAfectada, acc);
  }

  const ncPorFactura = new Map<string, number>();
  for (const nc of dataset.notasCredito) {
    ncPorFactura.set(nc.facturaAfectada, (ncPorFactura.get(nc.facturaAfectada) ?? 0) + nc.monto);
  }

  const facturasConEstado: FacturaConEstado[] = dataset.facturas.map((f: Factura) => {
    const pago = pagosPorFactura.get(f.nroDocFiscal);
    const montoPagado = pago?.total ?? 0;
    const montoNotaCredito = ncPorFactura.get(f.nroDocFiscal) ?? 0;
    const saldoPendiente = Math.max(0, f.totalAmount - montoPagado - montoNotaCredito);

    let estado: EstadoFactura;
    let diasCobro: number | null = null;
    let diasVencida: number | null = null;

    if (saldoPendiente <= 0.01) {
      estado = "pagada";
      if (pago) {
        diasCobro = daysBetween(f.fechaEmision, pago.ultimaFecha);
        if (diasCobro < DIAS_TOLERANCIA_ANOMALIA) {
          alerts.push({
            type: "dias_cobro_negativo",
            nroDocFiscal: f.nroDocFiscal,
            razonSocial: f.razonSocial,
            message: `${f.nroDocFiscal}: pago registrado ${Math.abs(diasCobro)} día(s) antes de la emisión — revisar`,
          });
        }
      }
    } else if (f.fechaVto < hoy) {
      estado = "vencida";
      diasVencida = daysBetween(f.fechaVto, hoy);
      alerts.push({
        type: "factura_vencida",
        nroDocFiscal: f.nroDocFiscal,
        razonSocial: f.razonSocial,
        message: `${f.razonSocial}: factura ${f.nroDocFiscal} vencida hace ${diasVencida} día(s), saldo S/ ${saldoPendiente.toFixed(2)}`,
      });
    } else if (montoPagado > 0) {
      estado = "parcial";
    } else {
      estado = "pendiente";
    }

    return { ...f, montoPagado, montoNotaCredito, saldoPendiente, estado, diasCobro, diasVencida };
  });

  const totalCobrado = facturasConEstado.reduce((acc, f) => acc + f.montoPagado, 0);
  const totalNotasCredito = dataset.notasCredito.reduce((acc, nc) => acc + nc.monto, 0);

  // --- Clasificación heurística de NC por motivo estimado -------------------
  const facturasPorDoc = new Map<string, Factura>();
  dataset.facturas.forEach((f) => facturasPorDoc.set(f.nroDocFiscal, f));

  const notasCreditoClasificadas: NotaCreditoClasificada[] = dataset.notasCredito.map((nc) => {
    const facturaOrigen = facturasPorDoc.get(nc.facturaAfectada);
    if (!facturaOrigen) {
      return { ...nc, motivoEstimado: "sin_factura_asociada" as MotivoNCEstimado, diasDesdeFactura: null };
    }
    const diasDesdeFactura = daysBetween(facturaOrigen.fechaEmision, nc.fechaEmision);
    const motivoEstimado: MotivoNCEstimado =
      diasDesdeFactura >= 0 && diasDesdeFactura <= DIAS_VENTANA_ERROR_OPERATIVO
        ? "posible_error_operativo"
        : "posible_ajuste_comercial";
    return { ...nc, motivoEstimado, diasDesdeFactura };
  });

  // --- Antigüedad de pagos huérfanos aún sin identificar ---------------------
  // Proxy de "tiempo de identificación de depósitos": días transcurridos
  // desde que se registró el pago hasta hoy, para los que siguen sin
  // matchear ninguna factura del extracto. No mide el tiempo real que tomó
  // (o tomará) resolverlos — mide cuánto llevan pendientes a la fecha de
  // corte, que es la mejor aproximación disponible con este dataset.
  const antiguedadHuerfanos = pagosHuerfanos.map((p) => ({
    razonSocial: p.razonSocial,
    fechaPago: p.fechaPago,
    diasSinIdentificar: daysBetween(p.fechaPago, hoy),
  }));
  const diasPromedioSinIdentificar = antiguedadHuerfanos.length
    ? antiguedadHuerfanos.reduce((acc, p) => acc + p.diasSinIdentificar, 0) / antiguedadHuerfanos.length
    : 0;
  const pagosHuerfanosMasAntiguos = [...antiguedadHuerfanos]
    .sort((a, b) => b.diasSinIdentificar - a.diasSinIdentificar)
    .slice(0, 10);

  return {
    facturas: facturasConEstado,
    pagosHuerfanos,
    alerts,
    totalCobrado,
    totalNotasCredito,
    notasCreditoClasificadas,
    diasPromedioSinIdentificar,
    pagosHuerfanosMasAntiguos,
  };
}
