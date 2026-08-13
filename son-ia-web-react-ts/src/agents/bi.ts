import { daysBetween } from "../lib/csv";
import type { BiResult, Cliente, ClienteRiesgo, CobranzasResult, FacturacionResult, RawDataset } from "../lib/types";

const DIAS_PROVISION_COBRANZA_DUDOSA = 60; // saldo vencido > 60 días -> PCD
const VENTANA_30D = 30;

/**
 * Agente de BI.
 * No vuelve a tocar los CSV: consume las salidas ya conciliadas de
 * Facturación y Cobranzas y las convierte en los indicadores que pide
 * la ficha del desafío (ratio cobrado/facturado a 30 días, período medio
 * de cobro, provisión de cobranza dudosa, notas de crédito por
 * refacturación) más una lista de clientes en riesgo para "oportunidades
 * de recupero".
 */
export function runBiAgent(dataset: RawDataset, facturacion: FacturacionResult, cobranzas: CobranzasResult, hoy: Date = new Date()): BiResult {
  const totalFacturado = facturacion.totalFacturado;
  const totalCobrado = cobranzas.totalCobrado;
  const ratioCobradoFacturado = totalFacturado > 0 ? (totalCobrado / totalFacturado) * 100 : 0;

  // Ventana de 30 días: solo facturas emitidas en los últimos 30 días respecto a "hoy"
  const facturas30d = cobranzas.facturas.filter((f) => daysBetween(f.fechaEmision, hoy) <= VENTANA_30D && daysBetween(f.fechaEmision, hoy) >= 0);
  const facturado30d = facturas30d.reduce((acc, f) => acc + f.totalAmount, 0);
  const cobrado30d = facturas30d.reduce((acc, f) => acc + f.montoPagado, 0);
  const ratioCobradoFacturado30d = facturado30d > 0 ? (cobrado30d / facturado30d) * 100 : 0;

  const pagadas = cobranzas.facturas.filter((f) => f.estado === "pagada" && f.diasCobro != null);
  const periodoMedioCobroDias = pagadas.length
    ? pagadas.reduce((acc, f) => acc + (f.diasCobro ?? 0), 0) / pagadas.length
    : 0;

  const vencidas = cobranzas.facturas.filter((f) => f.estado === "vencida");
  const provisionCobranzaDudosa = vencidas
    .filter((f) => (f.diasVencida ?? 0) > DIAS_PROVISION_COBRANZA_DUDOSA)
    .reduce((acc, f) => acc + f.saldoPendiente, 0);

  const totalNotasCredito = cobranzas.totalNotasCredito;
  const ratioNotasCredito = totalFacturado > 0 ? (totalNotasCredito / totalFacturado) * 100 : 0;

  const montoNCPosibleErrorOperativo = cobranzas.notasCreditoClasificadas
    .filter((nc) => nc.motivoEstimado === "posible_error_operativo")
    .reduce((acc, nc) => acc + nc.monto, 0);
  const montoNCPosibleAjusteComercial = cobranzas.notasCreditoClasificadas
    .filter((nc) => nc.motivoEstimado === "posible_ajuste_comercial")
    .reduce((acc, nc) => acc + nc.monto, 0);

  // Clientes en riesgo: agrupar saldo vencido por razonSocial, ordenar desc
  const riesgoPorCliente = new Map<string, ClienteRiesgo>();
  for (const f of vencidas) {
    const actual = riesgoPorCliente.get(f.razonSocial) ?? {
      razonSocial: f.razonSocial,
      saldoVencido: 0,
      facturasVencidas: 0,
      diasVencidaMax: 0,
    };
    actual.saldoVencido += f.saldoPendiente;
    actual.facturasVencidas += 1;
    actual.diasVencidaMax = Math.max(actual.diasVencidaMax, f.diasVencida ?? 0);
    riesgoPorCliente.set(f.razonSocial, actual);
  }
  const clientesEnRiesgo = Array.from(riesgoPorCliente.values())
    .sort((a, b) => b.saldoVencido - a.saldoVencido)
    .slice(0, 10);

  const clientesPorRazonSocial = new Map<string, Cliente>();
  dataset.clientes.forEach((c) => clientesPorRazonSocial.set(c.razonSocial, c));
  const razonesConFactura = new Set(dataset.facturas.map((f) => f.razonSocial));
  let clientesSunatIrregular = 0;
  razonesConFactura.forEach((rs) => {
    const c = clientesPorRazonSocial.get(rs);
    if (c && (c.sunatEstadoRuc !== "HABIDO" || c.sunatEstadoContribuyente !== "ACTIVO")) {
      clientesSunatIrregular += 1;
    }
  });

  return {
    totalFacturado,
    totalCobrado,
    ratioCobradoFacturado,
    ratioCobradoFacturado30d,
    periodoMedioCobroDias,
    provisionCobranzaDudosa,
    totalNotasCredito,
    ratioNotasCredito,
    montoNCPosibleErrorOperativo,
    montoNCPosibleAjusteComercial,
    facturasVencidasSinPago: vencidas.length,
    clientesEnRiesgo,
    clientesSunatIrregular,
  };
}
