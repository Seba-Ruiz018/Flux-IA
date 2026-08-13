import { TAB_ICONS } from "./Icons";

const TABS = [
  { id: "panel", label: "Panel general" },
  { id: "facturacion", label: "Facturación" },
  { id: "cobranzas", label: "Cobranzas" },
  { id: "bi", label: "BI y predicción" },
  { id: "datos", label: "Datos" },
  { id: "asistente", label: "Asistente IA" },
];

export function Sidebar({ activeTab, onSelect, open }) {
  return (
    <aside className={"sidebar" + (open ? " open" : "")}>
      <div className="brand">
        <div className="brand-mark">S</div>
        Flux-IA
        <span className="beta-tag">Beta</span>
      </div>
      <nav className="nav-list">
        {TABS.map((tab) => {
          const Icon = TAB_ICONS[tab.id];
          return (
            <button
              key={tab.id}
              className={"nav-item" + (activeTab === tab.id ? " active" : "")}
              onClick={() => onSelect(tab.id)}
            >
              <Icon />
              {tab.label}
            </button>
          );
        })}
      </nav>
      <div className="sidebar-footer">
        Integratel Perú (Movistar)
        <br />
        Hackathon · AI Telecom Challenge 2026
        <br />
        Desafío SON-IA — prototipo
      </div>
    </aside>
  );
}

export function BottomNav({ activeTab, onSelect }) {
  const shortLabel = {
    panel: "Panel",
    facturacion: "Facturación",
    cobranzas: "Cobranzas",
    bi: "BI",
    datos: "Datos",
    asistente: "IA",
  };
  return (
    <nav className="bottom-nav">
      {TABS.map((tab) => {
        const Icon = TAB_ICONS[tab.id];
        return (
          <button
            key={tab.id}
            className={"nav-item" + (activeTab === tab.id ? " active" : "")}
            onClick={() => onSelect(tab.id)}
          >
            <Icon />
            {shortLabel[tab.id]}
          </button>
        );
      })}
    </nav>
  );
}

export const TAB_META = {
  panel: { title: "Panel general", sub: "Orquestador coordinando el ciclo del ingreso" },
  facturacion: { title: "Facturación", sub: "Validación automática antes de emitir" },
  cobranzas: { title: "Cobranzas", sub: "Clasificación de correos en lenguaje natural" },
  bi: { title: "BI y predicción", sub: "Métricas, alertas y proyección de recupero" },
  datos: { title: "Datos", sub: "Carga tu propio dataset en formato CSV" },
  asistente: { title: "Asistente IA", sub: "Chat con Claude sobre el ciclo procesado" },
};
