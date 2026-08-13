import { ingestFiles, type IngestionOutcome } from "../lib/ingestion";
import { runFacturacionAgent } from "./facturacion";
import { runCobranzasAgent } from "./cobranzas";
import { runBiAgent } from "./bi";
import { runPrediccionAgent } from "./prediccion";
import type { AhorroEstimado, DecisionOrquestador, PipelineResult } from "../lib/types";

export type OrquestadorStage = "ingesta" | "facturacion" | "cobranzas" | "bi" | "prediccion" | "listo";

export interface OrquestadorProgress {
  stage: OrquestadorStage;
  message: string;
}

// Supuesto declarado para la estimación de ahorro de tiempo (ver AhorroEstimado
// en types.ts). No es una medición real de un proceso manual — es una
// estimación conservadora típica de conciliación manual factura-por-factura
// en Excel, configurable acá para que el equipo la ajuste con su propio dato.
const MINUTOS_MANUALES_POR_TRANSACCION = 3;

// Umbrales que el orquestador usa para decidir qué recomendar. Antes la
// secuencia era fija sin importar los datos; ahora, aunque el orden de
// ejecución de los agentes sigue siendo el lógico (cada uno depende de la
// salida del anterior), las DECISIONES que reporta sí cambian según lo que
// encuentra en los datos — esto es lo que la ficha pide como "orquestador
// que coordina dinámicamente", más allá de imprimir un log fijo.
const UMBRAL_ALERTA_FACTURACION_PCT = 5; // % de facturas con alerta
const UMBRAL_RATIO_30D_BAJO_PCT = 70; // ratio cobrado/facturado a 30 días

/**
 * Corre el pipeline completo: ingesta los archivos, corre Facturación,
 * Cobranzas, BI y Predicción, y va tomando decisiones basadas en lo que
 * encuentra en cada etapa (no solo reporta progreso, también prioriza).
 */
export async function runPipeline(
  files: File[],
  onProgress?: (p: OrquestadorProgress) => void,
  hoy: Date = new Date()
): Promise<{ result: PipelineResult; ingestion: IngestionOutcome }> {
  const inicio = performance.now();
  const decisiones: DecisionOrquestador[] = [];

  onProgress?.({ stage: "ingesta", message: "Leyendo e identificando los archivos cargados..." });
  const ingestion = await ingestFiles(files);
  decisiones.push({
    etapa: "ingesta",
    decision: `${ingestion.statuses.length} archivo(s) identificados y ruteados por firma de columnas`,
    motivo: "Detección automática de tipo de archivo, no depende del nombre",
  });

  onProgress?.({ stage: "facturacion", message: "Validando clientes SUNAT y detectando anomalías en facturas..." });
  const facturacion = runFacturacionAgent(ingestion.dataset);
  const pctAlertaFacturacion =
    facturacion.facturas.length > 0 ? (facturacion.facturasConAlerta / facturacion.facturas.length) * 100 : 0;
  if (pctAlertaFacturacion > UMBRAL_ALERTA_FACTURACION_PCT) {
    decisiones.push({
      etapa: "facturacion",
      decision: "Priorizar revisión de facturación antes de reportar KPIs de cobranza",
      motivo: `${pctAlertaFacturacion.toFixed(1)}% de las facturas tiene alguna alerta (umbral: ${UMBRAL_ALERTA_FACTURACION_PCT}%)`,
    });
  } else {
    decisiones.push({
      etapa: "facturacion",
      decision: "Continuar flujo normal hacia cobranzas",
      motivo: `Solo ${pctAlertaFacturacion.toFixed(1)}% de las facturas tiene alertas, bajo el umbral de ${UMBRAL_ALERTA_FACTURACION_PCT}%`,
    });
  }

  onProgress?.({ stage: "cobranzas", message: "Conciliando pagos y notas de crédito contra las facturas..." });
  const cobranzas = runCobranzasAgent(ingestion.dataset, hoy);
  if (cobranzas.pagosHuerfanos.length > 0) {
    decisiones.push({
      etapa: "cobranzas",
      decision: "Marcar conciliación bancaria como pendiente de revisión manual",
      motivo: `${cobranzas.pagosHuerfanos.length} pago(s) no matchean ninguna factura del extracto (antigüedad promedio: ${cobranzas.diasPromedioSinIdentificar.toFixed(0)} días)`,
    });
  }

  onProgress?.({ stage: "bi", message: "Calculando KPIs y detectando clientes en riesgo..." });
  const bi = runBiAgent(ingestion.dataset, facturacion, cobranzas, hoy);
  if (bi.ratioCobradoFacturado30d < UMBRAL_RATIO_30D_BAJO_PCT) {
    decisiones.push({
      etapa: "bi",
      decision: "Escalar a mesa de recupero: priorizar contacto con los clientes en riesgo del ranking",
      motivo: `Ratio cobrado/facturado a 30 días de ${bi.ratioCobradoFacturado30d.toFixed(1)}%, bajo el umbral de ${UMBRAL_RATIO_30D_BAJO_PCT}%`,
    });
  } else {
    decisiones.push({
      etapa: "bi",
      decision: "Cobranza a 30 días dentro de rango esperado, sin escalamiento",
      motivo: `Ratio cobrado/facturado a 30 días de ${bi.ratioCobradoFacturado30d.toFixed(1)}%`,
    });
  }

  onProgress?.({ stage: "prediccion", message: "Proyectando cobros, cartera vencida y DSO de las próximas semanas..." });
  const prediccion = runPrediccionAgent(ingestion.dataset, cobranzas, bi.ratioCobradoFacturado30d, hoy);
  if (prediccion.cobros.tendencia === "decreciente") {
    decisiones.push({
      etapa: "prediccion",
      decision: "Alertar tendencia de cobros a la baja en el panel",
      motivo: `La regresión sobre las últimas ${prediccion.cobros.historico.length} semanas muestra pendiente negativa (R²=${prediccion.cobros.confiabilidad})`,
    });
  }

  onProgress?.({ stage: "listo", message: "Ciclo cerrado." });

  const fin = performance.now();
  const segundosPipelineReal = Math.round(((fin - inicio) / 1000) * 100) / 100;
  const transaccionesConciliadas =
    ingestion.dataset.facturas.length + ingestion.dataset.pagos.length + ingestion.dataset.notasCredito.length;
  const ahorroEstimado: AhorroEstimado = {
    transaccionesConciliadas,
    minutosManualesPorTransaccionAsumidos: MINUTOS_MANUALES_POR_TRANSACCION,
    horasManualesEstimadas: Math.round((transaccionesConciliadas * MINUTOS_MANUALES_POR_TRANSACCION) / 60),
    segundosPipelineReal,
    supuesto: `Estimación, no medición: asume ${MINUTOS_MANUALES_POR_TRANSACCION} min de revisión manual por factura/pago/NC en un proceso tipo Excel. El tiempo real del pipeline (${segundosPipelineReal}s) sí es una medición directa.`,
  };

  const result: PipelineResult = {
    dataset: ingestion.dataset,
    facturacion,
    cobranzas,
    bi,
    prediccion,
    decisiones,
    ahorroEstimado,
    procesadoEn: new Date(),
  };

  return { result, ingestion };
}
