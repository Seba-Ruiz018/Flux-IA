import type { BiResult, PrediccionResult, SerieSemanal } from "../lib/types";

interface BiTabProps {
  bi: BiResult | null;
  prediccion: PrediccionResult | null;
}

const fmt = (n: number) => n.toLocaleString("es-PE", { style: "currency", currency: "PEN" });

function MiniSerie({ historico, proyeccion, formatValue }: { historico: SerieSemanal[]; proyeccion: SerieSemanal[]; formatValue: (n: number) => string }) {
  const serie = [...historico, ...proyeccion];
  if (serie.length === 0) return <div style={{ fontSize: 12, color: "var(--muted)" }}>Sin historial suficiente para proyectar.</div>;
  const max = Math.max(...serie.map((s) => s.valor), 1);
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 64 }}>
      {serie.map((s, i) => (
        <div
          key={i}
          title={`${s.semana}: ${formatValue(s.valor)}${s.proyectado ? " (proyectado)" : ""}`}
          style={{
            flex: 1,
            height: `${Math.max(4, (s.valor / max) * 100)}%`,
            background: s.proyectado ? "var(--coral-500, #c96b4a)" : "var(--teal-400)",
            opacity: s.proyectado ? 0.65 : 1,
            borderRadius: 2,
          }}
        />
      ))}
    </div>
  );
}

export function BiTab({ bi, prediccion }: BiTabProps) {
  if (!bi) {
    return (
      <section className="tab-section">
        <div className="card">
          <div className="card-title">Sin datos procesados</div>
          <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 8 }}>
            Ve a la pestaña <b>Datos</b> y carga los extractos CSV para ver aquí las métricas de BI.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="tab-section">
      <div className="card">
        <div className="card-head">
          <div>
            <div className="card-title">Indicadores del ciclo del ingreso</div>
            <div className="card-sub">Calculados sobre el dataset cargado</div>
          </div>
        </div>
        <div className="content-grid">
          <div>
            <div className="agent-desc" style={{ marginBottom: 10 }}>
              Ratio cobrado / facturado ({bi.ratioCobradoFacturado.toFixed(1)}% global)
            </div>
            <div className="kpi-bar" style={{ height: 10, marginBottom: 16 }}>
              <div className="kpi-bar-fill" style={{ width: `${Math.min(100, bi.ratioCobradoFacturado)}%` }} />
            </div>
            <div className="agent-desc" style={{ marginBottom: 10 }}>
              Ratio cobrado / facturado a 30 días ({bi.ratioCobradoFacturado30d.toFixed(1)}%)
            </div>
            <div className="kpi-bar" style={{ height: 10, marginBottom: 16 }}>
              <div className="kpi-bar-fill" style={{ width: `${Math.min(100, bi.ratioCobradoFacturado30d)}%` }} />
            </div>
            <div className="agent-desc" style={{ marginBottom: 10 }}>
              Notas de crédito sobre lo facturado ({bi.ratioNotasCredito.toFixed(2)}%)
            </div>
            <div className="kpi-bar" style={{ height: 10, background: "var(--line)" }}>
              <div
                className="kpi-bar-fill"
                style={{ width: `${Math.min(100, bi.ratioNotasCredito * 10)}%`, background: "var(--coral-500)" }}
              />
            </div>
          </div>
          <div>
            <div className="agent-desc" style={{ marginBottom: 10 }}>Resumen</div>
            <div style={{ fontSize: 13, lineHeight: 2 }}>
              <div>Período medio de cobro: <b>{bi.periodoMedioCobroDias.toFixed(1)} días</b></div>
              <div>Provisión de cobranza dudosa: <b>{fmt(bi.provisionCobranzaDudosa)}</b></div>
              <div>Facturas vencidas sin pago: <b>{bi.facturasVencidasSinPago}</b></div>
              <div>Total notas de crédito: <b>{fmt(bi.totalNotasCredito)}</b></div>
              <div>Clientes con irregularidad SUNAT facturados: <b>{bi.clientesSunatIrregular}</b></div>
            </div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <div>
            <div className="card-title">Notas de crédito por motivo estimado</div>
            <div className="card-sub">
              Heurística por proximidad de fechas (el extracto no trae campo "motivo") — proxy, no dato certero
            </div>
          </div>
        </div>
        <div style={{ fontSize: 13, lineHeight: 2 }}>
          <div>Posible error operativo (NC emitida ≤10 días de la factura): <b>{fmt(bi.montoNCPosibleErrorOperativo)}</b></div>
          <div>Posible ajuste comercial u otro motivo: <b>{fmt(bi.montoNCPosibleAjusteComercial)}</b></div>
        </div>
      </div>

      {prediccion && (
        <div className="card">
          <div className="card-head">
            <div>
              <div className="card-title">Predicción y proyecciones</div>
              <div className="card-sub">Tendencias y cartera vencida proyectadas a partir del histórico</div>
            </div>
          </div>
          <div className="content-grid">
            <div>
              <div className="agent-desc" style={{ marginBottom: 6 }}>
                Cobros semanales — tendencia <b>{prediccion.cobros.tendencia}</b>
              </div>
              <MiniSerie historico={prediccion.cobros.historico} proyeccion={prediccion.cobros.proyeccion} formatValue={fmt} />
              <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 6 }}>
                Histórico real · próximas {prediccion.cobros.proyeccion.length} semanas proyectadas
              </div>
            </div>
            <div>
              <div className="agent-desc" style={{ marginBottom: 6 }}>
                DSO (días de cobro) por cohorte semanal
              </div>
              <MiniSerie historico={prediccion.dso.historico} proyeccion={prediccion.dso.proyeccion} formatValue={(n) => `${n} días`} />
            </div>
          </div>

          <div style={{ marginTop: 20 }}>
            <div className="agent-desc" style={{ marginBottom: 6 }}>
              Cartera vencida proyectada (próximas {prediccion.carteraVencida.proyeccion.length} semanas)
            </div>
            <MiniSerie historico={[]} proyeccion={prediccion.carteraVencida.proyeccion} formatValue={fmt} />
            <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 6 }}>
              Actual: {fmt(prediccion.carteraVencida.actual)}
            </div>
          </div>

          {prediccion.clientesPropension.length > 0 && (
            <div style={{ marginTop: 20 }}>
              <div className="agent-desc" style={{ marginBottom: 10 }}>
                Score de propensión al impago
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Cliente</th>
                      <th>Score</th>
                      <th>Facturas históricas</th>
                      <th>Vencidas &gt;60d</th>
                    </tr>
                  </thead>
                  <tbody>
                    {prediccion.clientesPropension.map((c) => (
                      <tr key={c.razonSocial}>
                        <td>{c.razonSocial}</td>
                        <td>{c.scorePropensionImpago}%</td>
                        <td>{c.facturasHistoricas}</td>
                        <td>{c.facturasVencidas60dHistoricas}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="card">
        <div className="card-head">
          <div>
            <div className="card-title">Clientes en riesgo (oportunidad de recupero)</div>
            <div className="card-sub">Top clientes por saldo vencido</div>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Cliente</th>
                <th>Saldo vencido</th>
                <th>Facturas vencidas</th>
                <th>Días vencida (máx.)</th>
              </tr>
            </thead>
            <tbody>
              {bi.clientesEnRiesgo.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ color: "var(--muted)" }}>
                    No hay clientes con facturas vencidas en este dataset.
                  </td>
                </tr>
              ) : (
                bi.clientesEnRiesgo.map((c) => (
                  <tr key={c.razonSocial}>
                    <td>{c.razonSocial}</td>
                    <td>{fmt(c.saldoVencido)}</td>
                    <td>{c.facturasVencidas}</td>
                    <td>{c.diasVencidaMax}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
