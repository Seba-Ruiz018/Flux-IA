// ---------------------------------------------------------------------------
// Tipos de dominio SON-IA — modelados 1:1 sobre el esquema real de los
// extractos B2B (pipe-delimited, ISO-8859-1/ASCII) provistos por Integratel.
//
// LLAVE DE UNIÓN ENTRE TABLAS: usar `razonSocial` (no el RUC).
// El campo NUMERO_IDENTIFICACION_FISCAL / NRO_IDENTIFICACION_FISCAL viene
// anonimizado de forma INDEPENDIENTE en cada extracto (misma empresa real,
// RUC distinto por archivo). Se verificó empíricamente contra los CSV:
// razonSocial matchea al 100% entre clientes/facturas/pagos/planta/NC,
// mientras que el RUC matchea entre clientes y facturas solo ~44%.
// El RUC se conserva como dato de referencia (ej. para el chequeo SUNAT),
// pero NUNCA debe usarse como foreign key entre tablas.
// ---------------------------------------------------------------------------

export type FuenteArchivo =
  | "clientes"
  | "planta_fija"
  | "planta_movil"
  | "pagos"
  | "facturas"
  | "notas_credito";

// --- 001_TBL_CLIENTES_B2B ---------------------------------------------------
export interface Cliente {
  segmentoPais: string;
  tipoDocumento: string;
  ruc: string;
  razonSocial: string;
  sunatEstadoRuc: "HABIDO" | "NO HABIDO" | string;
  sunatEstadoContribuyente: string; // ACTIVO | BAJA DE OFICIO | SUSPENSION TEMPORAL | ...
  departamento: string;
  provincia: string;
  distrito: string;
}

// --- 002_TBL_PLANTA_FIJA_B2B -------------------------------------------------
export interface PlantaFija {
  segmentoPais: string;
  ruc: string;
  razonSocial: string;
  codCliente: string;
  codCuenta: string;
  ciclo: string;
  fechaAlta: Date | null;
  statusDesc: "Active" | "Suspended" | string;
  lnPlanDesc: string;
  intPlanDesc: string;
  tvPlanDesc: string;
  subMainOfferDesc: string;
  esMovistarTotal: string;
}

// --- 003_TBL_PLANTA_MOVIL_B2B ------------------------------------------------
export interface PlantaMovil {
  segmentoPais: string;
  ruc: string;
  razonSocial: string;
  codCliente: string;
  codCuenta: string;
  producto: string;
  fechaAlta: Date | null;
  estadoLinea: "Activo" | "Suspendido" | "Corte" | string;
  tipoLinea: string;
  planPrincipal: string;
  cantPromociones: number;
  mesesPermanencia: number | null;
}

// --- 005_TBL_FACTURAS_B2B ----------------------------------------------------
export interface Factura {
  ruc: string;
  razonSocial: string;
  codCliente: string;
  codCuenta: string;
  nroDocFiscal: string;
  fuente: string;
  sistema: string;
  fechaEmision: Date;
  fechaVto: Date;
  moneda: string;
  netAmount: number;
  igv: number;
  totalAmount: number;
}

// --- 004_TBL_PAGOS_B2B --------------------------------------------------------
export interface Pago {
  tipoDocumento: string;
  ruc: string;
  razonSocial: string;
  codCliente: string;
  codCuenta: string;
  sistema: string;
  facturaAfectada: string;
  fechaPago: Date;
  moneda: string;
  subtotal: number;
  igv: number;
  montoPagado: number;
}

// --- 006_TBL_NOTAS_CREDITO_B2B -------------------------------------------------
export interface NotaCredito {
  ruc: string;
  razonSocial: string;
  codCliente: string;
  codCuenta: string;
  nroDocFiscal: string;
  fuente: string;
  sistema: string;
  facturaAfectada: string;
  fechaEmision: Date;
  moneda: string;
  montoSinIgv: number;
  subtotal: number;
  monto: number;
}

// --- Bundle crudo tras la ingesta --------------------------------------------
export interface RawDataset {
  clientes: Cliente[];
  plantaFija: PlantaFija[];
  plantaMovil: PlantaMovil[];
  facturas: Factura[];
  pagos: Pago[];
  notasCredito: NotaCredito[];
}

// --- Salida del agente de Facturación ----------------------------------------
export type FacturacionAlertType =
  | "cliente_no_habido"
  | "cliente_no_activo"
  | "factura_duplicada"
  | "monto_invalido"
  | "moneda_faltante"
  | "sin_planta_asociada";

export interface FacturacionAlert {
  type: FacturacionAlertType;
  nroDocFiscal?: string;
  razonSocial: string;
  message: string;
}

export interface FacturacionResult {
  facturas: Factura[];
  alerts: FacturacionAlert[];
  totalFacturado: number;
  facturasValidas: number;
  facturasConAlerta: number;
}

// --- Clasificación heurística de notas de crédito ----------------------------
// El extracto de NC no trae un campo "motivo", así que no se puede aislar con
// certeza cuáles son por error operativo (lo pide la ficha textualmente).
// Esto es un PROXY: si la NC se emitió pocos días después de la factura que
// afecta, es compatible con una corrección operativa (refacturación rápida);
// si se emitió mucho después, es más compatible con un ajuste comercial u
// otro motivo. Es una heurística declarada como tal, no una fuente de verdad.
export type MotivoNCEstimado = "posible_error_operativo" | "posible_ajuste_comercial" | "sin_factura_asociada";

export interface NotaCreditoClasificada extends NotaCredito {
  motivoEstimado: MotivoNCEstimado;
  diasDesdeFactura: number | null;
}

// --- Salida del agente de Cobranzas ------------------------------------------
export type EstadoFactura = "pagada" | "parcial" | "pendiente" | "vencida";

export interface FacturaConEstado extends Factura {
  montoPagado: number;
  montoNotaCredito: number;
  saldoPendiente: number;
  estado: EstadoFactura;
  diasCobro: number | null; // solo si estado === "pagada"
  diasVencida: number | null; // solo si estado === "vencida"
}

export type CobranzasAlertType = "pago_huerfano" | "dias_cobro_negativo" | "factura_vencida";

export interface CobranzasAlert {
  type: CobranzasAlertType;
  nroDocFiscal?: string;
  razonSocial: string;
  message: string;
}

export interface CobranzasResult {
  facturas: FacturaConEstado[];
  pagosHuerfanos: Pago[];
  alerts: CobranzasAlert[];
  totalCobrado: number;
  totalNotasCredito: number;
  notasCreditoClasificadas: NotaCreditoClasificada[];
  // Proxy de "tiempo de identificación de depósitos": para pagos huérfanos
  // que SIGUEN sin identificar a la fecha de corte, cuántos días llevan sin
  // resolverse (antigüedad de la excepción). No es tiempo de resolución
  // real (no tenemos el timestamp de cuándo se identificó) — es la mejor
  // aproximación posible con los datos disponibles, y se etiqueta como tal.
  diasPromedioSinIdentificar: number;
  pagosHuerfanosMasAntiguos: { razonSocial: string; fechaPago: Date; diasSinIdentificar: number }[];
}

// --- Salida del agente de BI --------------------------------------------------
export interface ClienteRiesgo {
  razonSocial: string;
  saldoVencido: number;
  facturasVencidas: number;
  diasVencidaMax: number;
}

export interface BiResult {
  totalFacturado: number;
  totalCobrado: number;
  ratioCobradoFacturado: number; // %
  ratioCobradoFacturado30d: number; // %
  periodoMedioCobroDias: number;
  provisionCobranzaDudosa: number; // suma de saldos vencidos > 60 días
  totalNotasCredito: number;
  ratioNotasCredito: number; // % de NC sobre lo facturado
  // Desglose heurístico (ver NotaCreditoClasificada) — proxy, no dato certero.
  montoNCPosibleErrorOperativo: number;
  montoNCPosibleAjusteComercial: number;
  facturasVencidasSinPago: number;
  clientesEnRiesgo: ClienteRiesgo[]; // top clientes por saldo vencido
  clientesSunatIrregular: number; // clientes NO HABIDO o no ACTIVO con facturación
}

// --- Salida del agente de Predicción -------------------------------------------
export interface SerieSemanal {
  semana: string; // "YYYY-MM-DD" = lunes de esa semana ISO
  valor: number;
  proyectado: boolean;
}

export interface PrediccionResult {
  cobros: {
    historico: SerieSemanal[];
    proyeccion: SerieSemanal[];
    confiabilidad: number; // R² del modelo, 0-1
    tendencia: "creciente" | "decreciente" | "estable";
  };
  dso: {
    historico: SerieSemanal[];
    proyeccion: SerieSemanal[];
    confiabilidad: number;
  };
  carteraVencida: {
    actual: number;
    proyeccion: SerieSemanal[];
    tasaNoCobroAsumida: number; // %
    supuestos: string;
  };
  clientesPropension: {
    razonSocial: string;
    scorePropensionImpago: number; // 0-100
    facturasHistoricas: number;
    facturasVencidas60dHistoricas: number;
  }[];
  metodologia: string;
}

// --- Log de decisiones del orquestador -----------------------------------------
export interface DecisionOrquestador {
  etapa: string;
  decision: string;
  motivo: string;
}

// --- Estimación de tiempo ahorrado por automatización ---------------------------
// Estimación explícita basada en un supuesto declarado (minutos de revisión
// manual por transacción conciliada), NO una medición de un proceso manual
// real. Se muestra siempre junto al supuesto para que sea auditable.
export interface AhorroEstimado {
  transaccionesConciliadas: number;
  minutosManualesPorTransaccionAsumidos: number;
  horasManualesEstimadas: number;
  segundosPipelineReal: number;
  supuesto: string;
}

// --- Resultado consolidado del orquestador ------------------------------------
export interface PipelineResult {
  dataset: RawDataset;
  facturacion: FacturacionResult;
  cobranzas: CobranzasResult;
  bi: BiResult;
  prediccion: PrediccionResult;
  decisiones: DecisionOrquestador[];
  ahorroEstimado: AhorroEstimado;
  procesadoEn: Date;
}
