import type { FacturacionResult } from "../lib/types";

interface FacturacionTabProps {
  facturacion: FacturacionResult | null;
}

const fmt = (n: number) => n.toLocaleString("es-PE", { style: "currency", currency: "PEN" });

export function FacturacionTab({ facturacion }: FacturacionTabProps) {
  if (!facturacion) {
    return (
      <section className="tab-section">
        <div className="card">
          <div className="card-title">Sin datos procesados</div>
          <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 8 }}>
            Ve a la pestaña <b>Datos</b> y carga los extractos CSV para ver aquí la validación real de
            facturación.
          </p>
        </div>
      </section>
    );
  }

  const alertasPorFactura = new Map<string, string[]>();
  facturacion.alerts.forEach((a) => {
    if (!a.nroDocFiscal) return;
    const arr = alertasPorFactura.get(a.nroDocFiscal) ?? [];
    arr.push(a.message);
    alertasPorFactura.set(a.nroDocFiscal, arr);
  });

  const filas = facturacion.facturas.slice(0, 200); // límite de render, el dataset completo puede ser grande

  return (
    <section className="tab-section">
      <div className="card">
        <div className="card-head">
          <div>
            <div className="card-title">Validación de facturación</div>
            <div className="card-sub">
              {facturacion.facturasValidas} válidas · {facturacion.facturasConAlerta} con alerta · total
              facturado {fmt(facturacion.totalFacturado)}
            </div>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Documento</th>
                <th>Cliente</th>
                <th>Emisión</th>
                <th>Vencimiento</th>
                <th>Monto</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => {
                const issues = alertasPorFactura.get(f.nroDocFiscal) ?? [];
                return (
                  <tr key={f.nroDocFiscal} className={issues.length ? "row-error" : ""}>
                    <td>{f.nroDocFiscal}</td>
                    <td>{f.razonSocial}</td>
                    <td>{f.fechaEmision.toLocaleDateString("es-PE")}</td>
                    <td>{f.fechaVto.toLocaleDateString("es-PE")}</td>
                    <td>{fmt(f.totalAmount)}</td>
                    <td>
                      {issues.length ? (
                        <span className="tag error" title={issues.join(" · ")}>
                          {issues.length} alerta(s)
                        </span>
                      ) : (
                        <span className="tag ok">válida</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {facturacion.facturas.length > filas.length && (
          <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 10 }}>
            Mostrando {filas.length} de {facturacion.facturas.length} facturas.
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-head">
          <div>
            <div className="card-title">Alertas del agente</div>
            <div className="card-sub">{facturacion.alerts.length} alerta(s) detectadas</div>
          </div>
        </div>
        {facturacion.alerts.slice(0, 30).map((a, i) => (
          <div key={i} style={{ padding: "8px 0", borderTop: i === 0 ? "none" : "1px solid var(--line)", fontSize: 13 }}>
            {a.message}
          </div>
        ))}
      </div>
    </section>
  );
}
