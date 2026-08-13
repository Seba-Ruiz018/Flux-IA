import type { Cliente, Factura, FacturacionAlert, FacturacionResult, RawDataset } from "../lib/types";

/**
 * Agente de Facturación.
 * Reglas de validación aplicadas sobre datos reales de Integratel:
 *  - Cliente con RUC "NO HABIDO" en SUNAT → riesgo de facturar a un domicilio
 *    fiscal no ubicable (afecta cobrabilidad y cumplimiento tributario).
 *  - Cliente con estado SUNAT distinto de "ACTIVO" (baja de oficio, baja
 *    definitiva, suspensión temporal) → riesgo de facturar a una empresa
 *    que ya no opera formalmente.
 *  - Factura con NRO_DOC_FISCAL duplicado → posible error de refacturación.
 *  - Monto total <= 0 → inconsistencia de cálculo.
 *  - Moneda vacía → dato incompleto que puede romper conciliaciones.
 */
export function runFacturacionAgent(dataset: RawDataset): FacturacionResult {
  const alerts: FacturacionAlert[] = [];

  const clientesPorRazonSocial = new Map<string, Cliente>();
  dataset.clientes.forEach((c) => clientesPorRazonSocial.set(c.razonSocial, c));

  const vistos = new Set<string>();
  const facturasConAlerta = new Set<string>();

  for (const f of dataset.facturas) {
    const cliente = clientesPorRazonSocial.get(f.razonSocial);

    if (cliente && cliente.sunatEstadoRuc !== "HABIDO") {
      alerts.push({
        type: "cliente_no_habido",
        nroDocFiscal: f.nroDocFiscal,
        razonSocial: f.razonSocial,
        message: `${f.razonSocial}: RUC en estado "${cliente.sunatEstadoRuc}" ante SUNAT`,
      });
      facturasConAlerta.add(f.nroDocFiscal);
    }

    if (cliente && cliente.sunatEstadoContribuyente !== "ACTIVO") {
      alerts.push({
        type: "cliente_no_activo",
        nroDocFiscal: f.nroDocFiscal,
        razonSocial: f.razonSocial,
        message: `${f.razonSocial}: contribuyente en estado "${cliente.sunatEstadoContribuyente}"`,
      });
      facturasConAlerta.add(f.nroDocFiscal);
    }

    if (vistos.has(f.nroDocFiscal)) {
      alerts.push({
        type: "factura_duplicada",
        nroDocFiscal: f.nroDocFiscal,
        razonSocial: f.razonSocial,
        message: `Documento ${f.nroDocFiscal} aparece más de una vez en el extracto`,
      });
      facturasConAlerta.add(f.nroDocFiscal);
    }
    vistos.add(f.nroDocFiscal);

    if (f.totalAmount <= 0) {
      alerts.push({
        type: "monto_invalido",
        nroDocFiscal: f.nroDocFiscal,
        razonSocial: f.razonSocial,
        message: `Monto total inválido (${f.totalAmount}) en ${f.nroDocFiscal}`,
      });
      facturasConAlerta.add(f.nroDocFiscal);
    }

    if (!f.moneda) {
      alerts.push({
        type: "moneda_faltante",
        nroDocFiscal: f.nroDocFiscal,
        razonSocial: f.razonSocial,
        message: `Factura ${f.nroDocFiscal} sin moneda especificada`,
      });
      facturasConAlerta.add(f.nroDocFiscal);
    }
  }

  const totalFacturado = dataset.facturas.reduce((acc, f) => acc + f.totalAmount, 0);

  return {
    facturas: dataset.facturas,
    alerts,
    totalFacturado,
    facturasValidas: dataset.facturas.length - facturasConAlerta.size,
    facturasConAlerta: facturasConAlerta.size,
  };
}
