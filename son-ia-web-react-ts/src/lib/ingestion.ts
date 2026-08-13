import { parseCsvFile, toNumber, toIntOrNull, parseFlexibleDate } from "./csv";
import type {
  FuenteArchivo,
  Cliente,
  PlantaFija,
  PlantaMovil,
  Factura,
  Pago,
  NotaCredito,
  RawDataset,
} from "./types";

// ---------------------------------------------------------------------------
// Detección de tipo de archivo por firma de columnas (no por nombre de
// archivo): cada tabla tiene al menos una columna que ninguna otra tiene,
// así que aunque el usuario arrastre los CSV en cualquier orden o con
// otro nombre de archivo, el orquestador identifica igual cuál es cuál.
// ---------------------------------------------------------------------------
const SIGNATURES: Record<FuenteArchivo, string> = {
  clientes: "SUNAT_ESTADO_RUC",
  planta_fija: "LN_PLAN_DESC",
  planta_movil: "ESTADO_LINEA",
  facturas: "CHARGE_TOTAL_AMOUNT",
  pagos: "MONTO_PAGADO",
  notas_credito: "MONTO_SIN_IGV",
};

export function detectFileType(headers: string[]): FuenteArchivo | null {
  for (const [tipo, columnaFirma] of Object.entries(SIGNATURES) as [FuenteArchivo, string][]) {
    if (headers.includes(columnaFirma)) return tipo;
  }
  return null;
}

// --- Mappers: fila cruda (Record<string,string>) -> entidad tipada -----------

function mapCliente(r: Record<string, string>): Cliente {
  return {
    segmentoPais: r.SEGMENTO_PAIS ?? "",
    tipoDocumento: r.TIPO_DOCUMENTO ?? "",
    ruc: r.NUMERO_IDENTIFICACION_FISCAL ?? "",
    razonSocial: r.RAZON_SOCIAL ?? "",
    sunatEstadoRuc: r.SUNAT_ESTADO_RUC ?? "",
    sunatEstadoContribuyente: r.SUNAT_ESTADO_CONTRIBUYENTE ?? "",
    departamento: r.SUNAT_DEPARTAMENTO ?? "",
    provincia: r.SUNAT_PROVINCIA ?? "",
    distrito: r.SUNAT_DISTRITO ?? "",
  };
}

function mapPlantaFija(r: Record<string, string>): PlantaFija {
  return {
    segmentoPais: r.SEGMENTO_PAIS ?? "",
    ruc: r.NUMERO_IDENTIFICACION_FISCAL ?? "",
    razonSocial: r.RAZON_SOCIAL ?? "",
    codCliente: r.COD_CLIENTE ?? "",
    codCuenta: r.COD_CUENTA ?? "",
    ciclo: r.CICLO ?? "",
    fechaAlta: parseFlexibleDate(r.FECHAALTA),
    statusDesc: r.STATUS_DESC ?? "",
    lnPlanDesc: r.LN_PLAN_DESC ?? "",
    intPlanDesc: r.INT_PLAN_DESC ?? "",
    tvPlanDesc: r.TV_PLAN_DESC ?? "",
    subMainOfferDesc: r.SUB_MAIN_OFFER_DESC ?? "",
    esMovistarTotal: r.ES_MOVISTARTOTAL ?? "",
  };
}

function mapPlantaMovil(r: Record<string, string>): PlantaMovil {
  return {
    segmentoPais: r.SEGMENTO_PAIS ?? "",
    ruc: r.NUMERO_IDENTIFICACION_FISCAL ?? "",
    razonSocial: r.RAZON_SOCIAL ?? "",
    codCliente: r.COD_CLIENTE ?? "",
    codCuenta: r.COD_CUENTA ?? "",
    producto: r.PRODUCTO ?? "",
    fechaAlta: parseFlexibleDate(r.FECHA_ALTA),
    estadoLinea: r.ESTADO_LINEA ?? "",
    tipoLinea: r.TIPO_LINEA ?? "",
    planPrincipal: r.PLAN_PRINCIPAL ?? "",
    cantPromociones: toNumber(r.CANT_PROMOCIONES),
    mesesPermanencia: toIntOrNull(r.Meses_Permanencia),
  };
}

function mapFactura(r: Record<string, string>): Factura {
  return {
    ruc: r.NUMERO_IDENTIFICACION_FISCAL ?? "",
    razonSocial: r.RAZON_SOCIAL ?? "",
    codCliente: r.COD_CLIENTE ?? "",
    codCuenta: r.COD_CUENTA ?? "",
    nroDocFiscal: r.NRO_DOC_FISCAL ?? "",
    fuente: r.FUENTE ?? "",
    sistema: r.SISTEMA ?? "",
    fechaEmision: parseFlexibleDate(r.FECHA_EMISION) ?? new Date(0),
    fechaVto: parseFlexibleDate(r.FECHA_VTO) ?? new Date(0),
    moneda: r.MONEDA ?? "",
    netAmount: toNumber(r.CHARGE_NET_AMOUNT),
    igv: toNumber(r.CHARGE_IGV_INVOICE),
    totalAmount: toNumber(r.CHARGE_TOTAL_AMOUNT),
  };
}

function mapPago(r: Record<string, string>): Pago {
  return {
    tipoDocumento: r.TIPO_DOCUMENTO ?? "",
    ruc: r.NRO_IDENTIFICACION_FISCAL ?? "",
    razonSocial: r.RAZON_SOCIAL ?? "",
    codCliente: r.COD_CLIENTE ?? "",
    codCuenta: r.COD_CUENTA ?? "",
    sistema: r.SISTEMA ?? "",
    facturaAfectada: r.FACTURA_AFECTADA ?? "",
    fechaPago: parseFlexibleDate(r.FECHA_PAGO) ?? new Date(0),
    moneda: r.MONEDA_FACTURA ?? "",
    subtotal: toNumber(r.SUBTOTAL),
    igv: toNumber(r.IGV),
    montoPagado: toNumber(r.MONTO_PAGADO),
  };
}

function mapNotaCredito(r: Record<string, string>): NotaCredito {
  return {
    ruc: r.NUMERO_IDENTIFICACION_FISCAL ?? "",
    razonSocial: r.RAZON_SOCIAL ?? "",
    codCliente: r.COD_CLIENTE ?? "",
    codCuenta: r.COD_CUENTA ?? "",
    nroDocFiscal: r.NRO_DOC_FISCAL ?? "",
    fuente: r.FUENTE ?? "",
    sistema: r.SISTEMA ?? "",
    facturaAfectada: r.FACTURA_AFECTADA ?? "",
    fechaEmision: parseFlexibleDate(r.FECHAEMISION) ?? new Date(0),
    moneda: r.MONEDA ?? "",
    montoSinIgv: toNumber(r.MONTO_SIN_IGV),
    subtotal: toNumber(r.SUBTOTAL),
    monto: toNumber(r.MONTO),
  };
}

export interface FileIngestionStatus {
  fileName: string;
  detectedType: FuenteArchivo | null;
  rowCount: number;
  error?: string;
}

export interface IngestionOutcome {
  dataset: RawDataset;
  statuses: FileIngestionStatus[];
}

/**
 * Ingesta un conjunto de archivos (uno o más, en cualquier orden). Cada archivo
 * se identifica por su firma de columnas; los tipos no reconocidos se
 * reportan en `statuses` pero no interrumpen el resto del proceso.
 * El pipeline funciona con cualquier subconjunto de datasets disponibles.
 */
export async function ingestFiles(files: File[]): Promise<IngestionOutcome> {
  const dataset: RawDataset = {
    clientes: [],
    plantaFija: [],
    plantaMovil: [],
    facturas: [],
    pagos: [],
    notasCredito: [],
  };
  const statuses: FileIngestionStatus[] = [];

  for (const file of files) {
    try {
      const { headers, rows } = await parseCsvFile(file);
      const tipo = detectFileType(headers);

      if (!tipo) {
        statuses.push({ fileName: file.name, detectedType: null, rowCount: rows.length, error: "Columnas no reconocidas" });
        continue;
      }

      switch (tipo) {
        case "clientes":
          dataset.clientes.push(...rows.map(mapCliente));
          break;
        case "planta_fija":
          dataset.plantaFija.push(...rows.map(mapPlantaFija));
          break;
        case "planta_movil":
          dataset.plantaMovil.push(...rows.map(mapPlantaMovil));
          break;
        case "facturas":
          dataset.facturas.push(...rows.map(mapFactura));
          break;
        case "pagos":
          dataset.pagos.push(...rows.map(mapPago));
          break;
        case "notas_credito":
          dataset.notasCredito.push(...rows.map(mapNotaCredito));
          break;
      }

      statuses.push({ fileName: file.name, detectedType: tipo, rowCount: rows.length });
    } catch (err) {
      statuses.push({
        fileName: file.name,
        detectedType: null,
        rowCount: 0,
        error: err instanceof Error ? err.message : "Error al leer el archivo",
      });
    }
  }

  return { dataset, statuses };
}
