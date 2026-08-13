import { IconSupervisor, IconInvoice, IconCollections, IconChart, IconTrend } from "./Icons";
import type { AhorroEstimado, DecisionOrquestador } from "../lib/types";

interface AgentStatus {
  cls: string;
  text: string;
}

interface ActivityItem {
  time: string;
  agent: string;
  text: string;
}

interface PanelTabProps {
  statuses: Record<"orquestador" | "facturacion" | "cobranzas" | "bi" | "prediccion", AgentStatus>;
  activity: ActivityItem[];
  onRunCycle: () => void;
  processing: boolean;
  hasFiles: boolean;
  decisiones: DecisionOrquestador[];
  ahorroEstimado: AhorroEstimado | null;
}

const AGENTS = [
  { key: "orquestador" as const, name: "Orquestador", desc: "Coordina el ciclo y toma decisiones según los datos", Icon: IconSupervisor },
  { key: "facturacion" as const, name: "Agente de facturación", desc: "Valida clientes SUNAT y detecta anomalías", Icon: IconInvoice },
  { key: "cobranzas" as const, name: "Agente de cobranzas", desc: "Concilia pagos y notas de crédito", Icon: IconCollections },
  { key: "bi" as const, name: "Agente de BI", desc: "Calcula KPIs y clientes en riesgo", Icon: IconChart },
  { key: "prediccion" as const, name: "Agente de predicción", desc: "Proyecta cobros, cartera vencida y DSO", Icon: IconTrend },
];

export function PanelTab({ statuses, activity, onRunCycle, processing, hasFiles, decisiones, ahorroEstimado }: PanelTabProps) {
  return (
    <section className="tab-section">
      <div className="content-grid">
        <div className="card">
          <div className="card-head">
            <div>
              <div className="card-title">Estado de agentes</div>
              <div className="card-sub">Coordinados por el orquestador</div>
            </div>
          </div>
          {AGENTS.map(({ key, name, desc, Icon }) => (
            <div className="agent-row" key={key}>
              <div className="agent-icon">
                <Icon />
              </div>
              <div>
                <div className="agent-name">{name}</div>
                <div className="agent-desc">{desc}</div>
              </div>
              <span className={"status-badge " + statuses[key].cls}>{statuses[key].text}</span>
            </div>
          ))}
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <div className="card-title">Actividad del ciclo</div>
              <div className="card-sub">Log en vivo del orquestador</div>
            </div>
            <button className="btn btn-primary" onClick={onRunCycle} disabled={processing || !hasFiles}>
              {processing ? "Procesando..." : "Procesar dataset"}
            </button>
          </div>
          {!hasFiles && (
            <div className="feed-item">
              <div className="feed-time">—</div>
              <div>
                Ve a la pestaña <b>Datos</b> y carga los extractos CSV para activar el pipeline.
              </div>
            </div>
          )}
          {activity.length === 0 && hasFiles ? (
            <div className="feed-item">
              <div className="feed-time">—</div>
              <div>
                Presiona <b>«Procesar dataset»</b> para correr el pipeline sobre los archivos cargados.
              </div>
            </div>
          ) : (
            activity.map((item, i) => (
              <div className="feed-item" key={i}>
                <div className="feed-time">{item.time}</div>
                <div>
                  <b>{item.agent}</b>: {item.text}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {decisiones.length > 0 && (
        <div className="card">
          <div className="card-head">
            <div>
              <div className="card-title">Decisiones del orquestador</div>
              <div className="card-sub">
                No es un log fijo: cada decisión depende de umbrales evaluados sobre los datos de este ciclo
              </div>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Etapa</th>
                  <th>Decisión</th>
                  <th>Motivo (basado en datos)</th>
                </tr>
              </thead>
              <tbody>
                {decisiones.map((d, i) => (
                  <tr key={i}>
                    <td style={{ textTransform: "capitalize" }}>{d.etapa}</td>
                    <td>{d.decision}</td>
                    <td style={{ color: "var(--muted)" }}>{d.motivo}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {ahorroEstimado && (
        <div className="card">
          <div className="card-head">
            <div>
              <div className="card-title">Automatización vs. proceso manual</div>
              <div className="card-sub">El tiempo del pipeline es medido; el ahorro es una estimación con supuesto declarado</div>
            </div>
          </div>
          <div style={{ fontSize: 13, lineHeight: 2 }}>
            <div>
              Pipeline procesó <b>{ahorroEstimado.transaccionesConciliadas.toLocaleString("es-PE")}</b> transacciones
              (facturas + pagos + NC) en <b>{ahorroEstimado.segundosPipelineReal}s</b> — tiempo real medido.
            </div>
            <div>
              Estimado equivalente manual: <b>{ahorroEstimado.horasManualesEstimadas.toLocaleString("es-PE")} horas</b>{" "}
              (supuesto: {ahorroEstimado.minutosManualesPorTransaccionAsumidos} min/transacción en Excel)
            </div>
            <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 6 }}>{ahorroEstimado.supuesto}</div>
          </div>
        </div>
      )}
    </section>
  );
}
