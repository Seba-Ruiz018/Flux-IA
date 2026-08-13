import { useState } from "react";
import { classifyEmailKeywords, correosEjemplo, labels } from "../data";
import { classifyEmailAI, isAiConfigured } from "../lib/aiClient";
import type { CobranzasResult } from "../lib/types";

interface CobranzasLogEntry {
  cliente: string;
  cat: string;
  fuente: "ia" | "reglas";
  razon?: string;
  urgente?: boolean;
}

interface CobranzasTabProps {
  cobranzas: CobranzasResult | null;
  log: CobranzasLogEntry[];
  onClassify: (entry: CobranzasLogEntry) => void;
}

const fmt = (n: number) => n.toLocaleString("es-PE", { style: "currency", currency: "PEN" });

const ESTADO_TAG: Record<string, string> = {
  pagada: "ok",
  parcial: "promesa",
  pendiente: "otro",
  vencida: "error",
};

interface ResultadoClasificacion {
  cat: string;
  hits: string[];
  fuente: "ia" | "reglas";
  razon?: string;
  urgente?: boolean;
}

export function CobranzasTab({ cobranzas, log, onClassify }: CobranzasTabProps) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<ResultadoClasificacion | null>(null);
  const [loading, setLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const aiConfigured = isAiConfigured();

  async function handleClassify() {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    setLoading(true);
    setAiError(null);

    if (aiConfigured) {
      try {
        const r = await classifyEmailAI(trimmed);
        const parsed: ResultadoClasificacion = { cat: r.cat, hits: [], fuente: "ia", razon: r.razon, urgente: r.urgente };
        setResult(parsed);
        onClassify({ cliente: "Correo manual", cat: r.cat, fuente: "ia", razon: r.razon, urgente: r.urgente });
        setLoading(false);
        return;
      } catch (err) {
        setAiError(err instanceof Error ? err.message : "Error llamando a la IA, se usó el clasificador por reglas");
      }
    }

    // Fallback determinista (sin key configurada, o la llamada a la IA falló)
    const r = classifyEmailKeywords(trimmed);
    const parsed: ResultadoClasificacion = { cat: r.cat, hits: r.hits, fuente: "reglas" };
    setResult(parsed);
    onClassify({ cliente: "Correo manual", cat: r.cat, fuente: "reglas" });
    setLoading(false);
  }

  return (
    <section className="tab-section">
      {cobranzas ? (
        <div className="card">
          <div className="card-head">
            <div>
              <div className="card-title">Conciliación de facturas</div>
              <div className="card-sub">
                {cobranzas.totalCobrado.toLocaleString("es-PE", { style: "currency", currency: "PEN" })} cobrado ·{" "}
                {cobranzas.pagosHuerfanos.length} pago(s) huérfano(s) sin factura asociada
              </div>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Documento</th>
                  <th>Cliente</th>
                  <th>Total</th>
                  <th>Pagado</th>
                  <th>Saldo</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {cobranzas.facturas
                  .filter((f) => f.estado !== "pagada")
                  .slice(0, 100)
                  .map((f) => (
                    <tr key={f.nroDocFiscal}>
                      <td>{f.nroDocFiscal}</td>
                      <td>{f.razonSocial}</td>
                      <td>{fmt(f.totalAmount)}</td>
                      <td>{fmt(f.montoPagado)}</td>
                      <td>{fmt(f.saldoPendiente)}</td>
                      <td>
                        <span className={"tag " + (ESTADO_TAG[f.estado] ?? "otro")}>
                          {f.estado}
                          {f.diasVencida ? ` · ${f.diasVencida}d` : ""}
                        </span>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 10 }}>
            Mostrando facturas no pagadas (parcial, pendiente, vencida). Las pagadas no se listan aquí para
            no saturar la tabla.
          </div>
        </div>
      ) : (
        <div className="card">
          <div className="card-title">Sin datos procesados</div>
          <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 8 }}>
            Ve a la pestaña <b>Datos</b> y carga los extractos CSV para ver aquí la conciliación real de
            pagos y notas de crédito.
          </p>
        </div>
      )}

      <div className="content-grid">
        <div className="card">
          <div className="card-head">
            <div>
              <div className="card-title">Clasificador de correos</div>
              <div className="card-sub">Pega o escribe un correo de cobranza para clasificarlo</div>
            </div>
            <span className={"status-badge " + (aiConfigured ? "ok" : "idle")}>
              {aiConfigured ? "IA real (Claude)" : "modo reglas (sin API key)"}
            </span>
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Ej: Buenas tardes, disculpe la demora, haremos el pago la próxima semana sin falta..."
          />
          <div className="sample-links">
            {Object.keys(correosEjemplo).map((key) => (
              <button
                key={key}
                className="sample-link"
                onClick={() => setText((correosEjemplo as Record<string, string>)[key])}
              >
                Ejemplo: {key === "otro" ? "ambiguo" : labels[key as keyof typeof labels].toLowerCase()}
              </button>
            ))}
          </div>
          <div style={{ marginTop: 12 }}>
            <button className="btn btn-primary" onClick={handleClassify} disabled={loading || !text.trim()}>
              {loading ? "Clasificando..." : "Clasificar correo"}
            </button>
          </div>
          {aiError && (
            <div style={{ fontSize: 12, color: "var(--coral-500, #b5401e)", marginTop: 8 }}>
              {aiError}
            </div>
          )}
          {result && (
            <div className="classify-result">
              <span className={"tag " + result.cat}>{labels[result.cat as keyof typeof labels]}</span>{" "}
              <span className={"status-badge " + (result.fuente === "ia" ? "ok" : "idle")} style={{ marginLeft: 6 }}>
                {result.fuente === "ia" ? "clasificado por IA" : "clasificado por reglas"}
              </span>
              {result.urgente && <span className="status-badge error" style={{ marginLeft: 6 }}>urgente</span>}
              <p>
                {result.fuente === "ia"
                  ? result.razon || "Sin justificación devuelta por el modelo."
                  : result.hits.length
                    ? "Frases detectadas que sustentan la clasificación:"
                    : "No se detectaron frases clave; el agente lo marca para revisión manual."}
              </p>
              {result.fuente === "reglas" && (
                <div className="chips">
                  {result.hits.map((h) => (
                    <span className="chip" key={h}>
                      {h}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <div className="card-title">Bandeja clasificada</div>
              <div className="card-sub">Historial de correos procesados por el agente</div>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>Clasificación</th>
                  <th>Fuente</th>
                </tr>
              </thead>
              <tbody>
                {log.length === 0 ? (
                  <tr>
                    <td colSpan={3} style={{ color: "var(--muted)" }}>
                      Aún no se han clasificado correos.
                    </td>
                  </tr>
                ) : (
                  log.map((item, i) => (
                    <tr key={i}>
                      <td>{item.cliente}</td>
                      <td>
                        <span className={"tag " + item.cat}>{labels[item.cat as keyof typeof labels]}</span>
                      </td>
                      <td style={{ fontSize: 12, color: "var(--muted)" }}>{item.fuente === "ia" ? "IA" : "reglas"}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {cobranzas && (
        <div className="content-grid">
          <div className="card">
            <div className="card-head">
              <div>
                <div className="card-title">Notas de crédito — motivo estimado</div>
                <div className="card-sub">Heurística por proximidad de fechas a la factura afectada</div>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Documento</th>
                    <th>Cliente</th>
                    <th>Monto</th>
                    <th>Motivo estimado</th>
                  </tr>
                </thead>
                <tbody>
                  {cobranzas.notasCreditoClasificadas.length === 0 ? (
                    <tr>
                      <td colSpan={4} style={{ color: "var(--muted)" }}>
                        No hay notas de crédito en este dataset.
                      </td>
                    </tr>
                  ) : (
                    cobranzas.notasCreditoClasificadas.slice(0, 50).map((nc) => (
                      <tr key={nc.nroDocFiscal}>
                        <td>{nc.nroDocFiscal}</td>
                        <td>{nc.razonSocial}</td>
                        <td>{fmt(nc.monto)}</td>
                        <td>
                          <span
                            className={
                              "tag " +
                              (nc.motivoEstimado === "posible_error_operativo"
                                ? "error"
                                : nc.motivoEstimado === "sin_factura_asociada"
                                  ? "otro"
                                  : "confirmado")
                            }
                          >
                            {nc.motivoEstimado === "posible_error_operativo"
                              ? "posible error operativo"
                              : nc.motivoEstimado === "sin_factura_asociada"
                                ? "sin factura asociada"
                                : "posible ajuste comercial"}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <div className="card-head">
              <div>
                <div className="card-title">Pagos huérfanos sin identificar</div>
                <div className="card-sub">
                  Antigüedad promedio: {cobranzas.diasPromedioSinIdentificar.toFixed(0)} días (proxy de tiempo de
                  identificación de depósitos)
                </div>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Cliente</th>
                    <th>Fecha de pago</th>
                    <th>Días sin identificar</th>
                  </tr>
                </thead>
                <tbody>
                  {cobranzas.pagosHuerfanosMasAntiguos.length === 0 ? (
                    <tr>
                      <td colSpan={3} style={{ color: "var(--muted)" }}>
                        No hay pagos huérfanos en este dataset.
                      </td>
                    </tr>
                  ) : (
                    cobranzas.pagosHuerfanosMasAntiguos.map((p, i) => (
                      <tr key={i}>
                        <td>{p.razonSocial}</td>
                        <td>{p.fechaPago.toLocaleDateString("es-PE")}</td>
                        <td>{p.diasSinIdentificar}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
