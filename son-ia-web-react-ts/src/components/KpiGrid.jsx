import { fmt } from "../data";

export function KpiGrid({ metrics }) {
  return (
    <div className="kpi-grid">
      <div className="kpi-card">
        <div className="kpi-label">Facturado (dataset)</div>
        <div className="kpi-value">{fmt(metrics.facturadoTotal)}</div>
      </div>
      <div className="kpi-card">
        <div className="kpi-label">Ratio cobrado / facturado</div>
        <div className="kpi-value">{metrics.ratio}%</div>
        <div className="kpi-bar">
          <div className="kpi-bar-fill" style={{ width: `${metrics.ratio}%` }} />
        </div>
      </div>
      <div className="kpi-card">
        <div className="kpi-label">Período medio de cobro</div>
        <div className="kpi-value">{metrics.periodo} días</div>
      </div>
      <div className="kpi-card">
        <div className="kpi-label">Anomalías detectadas</div>
        <div className="kpi-value">{metrics.anomalias}</div>
      </div>
    </div>
  );
}
