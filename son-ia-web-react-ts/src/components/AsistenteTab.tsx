import { useState } from "react";
import { askAssistant, isAiConfigured, type ClaudeMessage } from "../lib/aiClient";
import type { PipelineResult } from "../lib/types";

interface AsistenteTabProps {
  pipelineResult: PipelineResult | null;
}

interface ChatTurn {
  role: "user" | "assistant";
  text: string;
}

/**
 * Reduce el PipelineResult completo a un resumen chico (no todo el dataset
 * crudo) para no gastar tokens de más y para que el modelo no reciba datos
 * de clientes que no hacen falta para responder preguntas de gestión.
 */
function buildContextSummary(result: PipelineResult) {
  return {
    procesadoEn: result.procesadoEn,
    facturacion: {
      totalFacturado: result.facturacion.totalFacturado,
      facturasValidas: result.facturacion.facturasValidas,
      facturasConAlerta: result.facturacion.facturasConAlerta,
      alertasPorTipo: countBy(result.facturacion.alerts, (a) => a.type),
    },
    cobranzas: {
      totalCobrado: result.cobranzas.totalCobrado,
      totalNotasCredito: result.cobranzas.totalNotasCredito,
      pagosHuerfanos: result.cobranzas.pagosHuerfanos.length,
      diasPromedioSinIdentificar: result.cobranzas.diasPromedioSinIdentificar,
      montoNCPosibleErrorOperativo: result.bi.montoNCPosibleErrorOperativo,
      montoNCPosibleAjusteComercial: result.bi.montoNCPosibleAjusteComercial,
    },
    bi: {
      ratioCobradoFacturado: result.bi.ratioCobradoFacturado,
      ratioCobradoFacturado30d: result.bi.ratioCobradoFacturado30d,
      periodoMedioCobroDias: result.bi.periodoMedioCobroDias,
      provisionCobranzaDudosa: result.bi.provisionCobranzaDudosa,
      facturasVencidasSinPago: result.bi.facturasVencidasSinPago,
      clientesSunatIrregular: result.bi.clientesSunatIrregular,
      topClientesEnRiesgo: result.bi.clientesEnRiesgo.slice(0, 10),
    },
    prediccion: {
      tendenciaCobros: result.prediccion.cobros.tendencia,
      confiabilidadCobros: result.prediccion.cobros.confiabilidad,
      carteraVencidaActual: result.prediccion.carteraVencida.actual,
      carteraVencidaProyectada8Semanas:
        result.prediccion.carteraVencida.proyeccion.length > 0
          ? result.prediccion.carteraVencida.proyeccion[result.prediccion.carteraVencida.proyeccion.length - 1].valor
          : null,
      topClientesPropensionImpago: result.prediccion.clientesPropension.slice(0, 5),
    },
    decisionesOrquestador: result.decisiones,
  };
}

function countBy<T>(items: T[], key: (t: T) => string) {
  const acc: Record<string, number> = {};
  for (const item of items) {
    const k = key(item);
    acc[k] = (acc[k] ?? 0) + 1;
  }
  return acc;
}

export function AsistenteTab({ pipelineResult }: AsistenteTabProps) {
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const aiConfigured = isAiConfigured();

  async function handleSend() {
    const pregunta = input.trim();
    if (!pregunta || loading || !pipelineResult) return;
    setInput("");
    setError(null);
    const nextTurns: ChatTurn[] = [...turns, { role: "user", text: pregunta }];
    setTurns(nextTurns);
    setLoading(true);
    try {
      const historial: ClaudeMessage[] = turns.map((t) => ({ role: t.role, content: t.text }));
      const respuesta = await askAssistant(pregunta, buildContextSummary(pipelineResult), historial);
      setTurns([...nextTurns, { role: "assistant", text: respuesta }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo consultar al asistente.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="tab-section">
      <div className="card">
        <div className="card-head">
          <div>
            <div className="card-title">Asistente IA</div>
            <div className="card-sub">Pregunta en lenguaje natural por el ciclo de facturación / cobranza / BI ya procesado</div>
          </div>
          <span className={"status-badge " + (aiConfigured ? "ok" : "idle")}>
            {aiConfigured ? "IA real (Claude)" : "sin configurar"}
          </span>
        </div>

        {!aiConfigured && (
          <div
            style={{
              border: "1px dashed var(--line)",
              borderRadius: 10,
              padding: 24,
              textAlign: "center",
              color: "var(--muted)",
              fontSize: 13,
            }}
          >
            Asistente sin configurar.
          </div>
        )}

        {aiConfigured && !pipelineResult && (
          <div
            style={{
              border: "1px dashed var(--line)",
              borderRadius: 10,
              padding: 24,
              textAlign: "center",
              color: "var(--muted)",
              fontSize: 13,
            }}
          >
            Ve a la pestaña <b>Datos</b> y procesa el dataset primero.
          </div>
        )}

        {aiConfigured && pipelineResult && (
          <>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 10,
                maxHeight: 420,
                overflowY: "auto",
                marginBottom: 14,
              }}
            >
              {turns.length === 0 && (
                <div style={{ fontSize: 13, color: "var(--muted)" }}>
                  Ejemplos: "¿cuántas facturas están vencidas?", "¿qué clientes tienen mayor riesgo de mora?",
                  "¿cómo viene la tendencia de cobros?"
                </div>
              )}
              {turns.map((t, i) => (
                <div
                  key={i}
                  style={{
                    alignSelf: t.role === "user" ? "flex-end" : "flex-start",
                    background: t.role === "user" ? "var(--teal-050)" : "#f1efe8",
                    borderRadius: 10,
                    padding: "10px 14px",
                    maxWidth: "85%",
                    fontSize: 13,
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {t.text}
                </div>
              ))}
              {loading && <div style={{ fontSize: 13, color: "var(--muted)" }}>Pensando...</div>}
            </div>

            {error && <div style={{ fontSize: 12, color: "var(--coral-500, #b5401e)", marginBottom: 8 }}>{error}</div>}

            <div style={{ display: "flex", gap: 8 }}>
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSend();
                }}
                placeholder="Escribe tu pregunta..."
                style={{
                  flex: 1,
                  border: "1px solid var(--line)",
                  borderRadius: 10,
                  padding: "10px 12px",
                  fontSize: 13,
                  fontFamily: "var(--font-body)",
                }}
              />
              <button className="btn btn-primary" onClick={handleSend} disabled={loading || !input.trim()}>
                Enviar
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
