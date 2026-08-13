import { useState } from "react";
import type { OrquestadorProgress } from "../agents/orquestador";
import type { FileIngestionStatus } from "../lib/ingestion";
import type { PipelineResult } from "../lib/types";

interface DatosTabProps {
  files: File[];
  onFilesSelected: (files: File[]) => void;
  onProcess: () => void;
  processing: boolean;
  progress: OrquestadorProgress | null;
  ingestionStatuses: FileIngestionStatus[];
  result: PipelineResult | null;
}

const TIPO_LABEL: Record<string, string> = {
  clientes: "Clientes",
  planta_fija: "Planta fija",
  planta_movil: "Planta móvil",
  facturas: "Facturas",
  pagos: "Pagos",
  notas_credito: "Notas de crédito",
};

export function DatosTab({
  files,
  onFilesSelected,
  onProcess,
  processing,
  progress,
  ingestionStatuses,
  result,
}: DatosTabProps) {
  const [dragOver, setDragOver] = useState(false);

  function handleInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    if (e.target.files) onFilesSelected(Array.from(e.target.files));
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files) onFilesSelected(Array.from(e.dataTransfer.files));
  }

  return (
    <section className="tab-section">
      <div className="card">
        <div className="card-head">
          <div>
            <div className="card-title">Cargar dataset real</div>
            <div className="card-sub">
              Arrastra uno o más extractos B2B en formato CSV. El orquestador detecta
              automáticamente el tipo de cada archivo por su contenido (clientes, planta fija, planta móvil,
              facturas, pagos, notas de crédito).
            </div>
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          style={{
            border: `1px dashed ${dragOver ? "var(--teal-400)" : "var(--line)"}`,
            borderRadius: 10,
            padding: 28,
            textAlign: "center",
            background: dragOver ? "var(--teal-050)" : "transparent",
            marginBottom: 14,
          }}
        >
          <p style={{ fontSize: 13, color: "var(--muted)", marginBottom: 12 }}>
            Arrastra aquí los archivos .csv, o
          </p>
          <label className="btn btn-primary" style={{ display: "inline-block" }}>
            Elegir archivos
            <input type="file" accept=".csv" multiple onChange={handleInputChange} style={{ display: "none" }} />
          </label>
        </div>

        {files.length > 0 && (
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 6 }}>
              {files.length} archivo(s) seleccionado(s):
            </div>
            <div className="chips">
              {files.map((f, i) => (
                <span className="chip" key={f.name + i}>
                  {f.name}
                </span>
              ))}
            </div>
          </div>
        )}

        <button className="btn btn-primary" onClick={onProcess} disabled={processing || files.length === 0}>
          {processing ? "Procesando..." : result ? "Reprocesar dataset" : "Procesar dataset"}
        </button>

        {processing && progress && (
          <div
            style={{
              marginTop: 14,
              padding: "10px 14px",
              borderRadius: 10,
              fontSize: 13,
              background: "var(--teal-050)",
              color: "#0b6b54",
            }}
          >
            {progress.message}
          </div>
        )}
      </div>

      {ingestionStatuses.length > 0 && (
        <div className="card">
          <div className="card-head">
            <div>
              <div className="card-title">Resultado de la ingesta</div>
              <div className="card-sub">Tipo de archivo detectado y filas leídas por cada uno</div>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Archivo</th>
                  <th>Tipo detectado</th>
                  <th>Filas</th>
                </tr>
              </thead>
              <tbody>
                {ingestionStatuses.map((s, i) => (
                  <tr key={s.fileName + i} className={s.error ? "row-error" : ""}>
                    <td>{s.fileName}</td>
                    <td>
                      {s.detectedType ? (
                        <span className="tag ok">{TIPO_LABEL[s.detectedType] ?? s.detectedType}</span>
                      ) : (
                        <span className="tag error">{s.error ?? "no reconocido"}</span>
                      )}
                    </td>
                    <td>{s.rowCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {result && (
        <div className="card">
          <div className="card-head">
            <div>
              <div className="card-title">Resumen del último procesamiento</div>
              <div className="card-sub">{result.procesadoEn.toLocaleString("es-PE")}</div>
            </div>
          </div>
          <div className="content-grid">
            <div>
              <div className="agent-desc" style={{ marginBottom: 8 }}>Facturación</div>
              <div style={{ fontSize: 13, marginBottom: 4 }}>
                {result.facturacion.facturas.length} facturas procesadas · {result.facturacion.facturasConAlerta} con alerta
              </div>
              <div className="agent-desc" style={{ marginBottom: 8, marginTop: 14 }}>Cobranzas</div>
              <div style={{ fontSize: 13 }}>
                {result.cobranzas.pagosHuerfanos.length} pago(s) huérfano(s) · {result.cobranzas.totalNotasCredito.toLocaleString("es-PE", { style: "currency", currency: "PEN" })} en notas de crédito
              </div>
            </div>
            <div>
              <div className="agent-desc" style={{ marginBottom: 8 }}>BI</div>
              <div style={{ fontSize: 13, marginBottom: 4 }}>
                {result.bi.clientesEnRiesgo.length} cliente(s) en riesgo · {result.bi.clientesSunatIrregular} con irregularidad SUNAT
              </div>
              <div style={{ fontSize: 13 }}>
                Provisión de cobranza dudosa:{" "}
                {result.bi.provisionCobranzaDudosa.toLocaleString("es-PE", { style: "currency", currency: "PEN" })}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
