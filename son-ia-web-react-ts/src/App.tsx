import { useState } from "react";
import { Sidebar, BottomNav, TAB_META } from "./components/Navigation";
import { IconMenu } from "./components/Icons";
import { KpiGrid } from "./components/KpiGrid";
import { PanelTab } from "./components/PanelTab";
import { FacturacionTab } from "./components/FacturacionTab";
import { CobranzasTab } from "./components/CobranzasTab";
import { BiTab } from "./components/BiTab";
import { DatosTab } from "./components/DatosTab";
import { AsistenteTab } from "./components/AsistenteTab";
import { runPipeline, type OrquestadorProgress, type OrquestadorStage } from "./agents/orquestador";
import type { FileIngestionStatus } from "./lib/ingestion";
import type { PipelineResult } from "./lib/types";

const IDLE_STATUS = { cls: "idle", text: "en espera" };

interface CobranzasLogEntry {
  cliente: string;
  cat: string;
  fuente: "ia" | "reglas";
  razon?: string;
  urgente?: boolean;
}

function nowLabel() {
  const d = new Date();
  return d.getHours().toString().padStart(2, "0") + ":" + d.getMinutes().toString().padStart(2, "0");
}

const STAGE_ORDER: OrquestadorStage[] = ["ingesta", "facturacion", "cobranzas", "bi", "prediccion", "listo"];

function computeStatuses(processing: boolean, stage: OrquestadorStage | null, result: PipelineResult | null) {
  if (!processing && result) {
    return {
      orquestador: { cls: "ok", text: "ciclo cerrado" },
      facturacion:
        result.facturacion.facturasConAlerta > 0
          ? { cls: "error", text: `${result.facturacion.facturasConAlerta} alerta(s)` }
          : { cls: "ok", text: "sin errores" },
      cobranzas: { cls: "ok", text: "completado" },
      bi: { cls: "ok", text: "completado" },
      prediccion: { cls: "ok", text: "completado" },
    };
  }
  if (!processing) {
    return {
      orquestador: IDLE_STATUS,
      facturacion: IDLE_STATUS,
      cobranzas: IDLE_STATUS,
      bi: IDLE_STATUS,
      prediccion: IDLE_STATUS,
    };
  }
  const idx = stage ? STAGE_ORDER.indexOf(stage) : 0;
  return {
    orquestador: { cls: "run", text: "coordinando" },
    facturacion: idx === 1 ? { cls: "run", text: "validando" } : idx > 1 ? { cls: "ok", text: "listo" } : IDLE_STATUS,
    cobranzas: idx === 2 ? { cls: "run", text: "conciliando" } : idx > 2 ? { cls: "ok", text: "listo" } : IDLE_STATUS,
    bi: idx === 3 ? { cls: "run", text: "calculando" } : idx > 3 ? { cls: "ok", text: "listo" } : IDLE_STATUS,
    prediccion: idx === 4 ? { cls: "run", text: "proyectando" } : idx > 4 ? { cls: "ok", text: "listo" } : IDLE_STATUS,
  };
}

export default function App() {
  const [tab, setTab] = useState("panel");
  const [menuOpen, setMenuOpen] = useState(false);

  // --- Pipeline de datos reales ---
  const [files, setFiles] = useState<File[]>([]);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<OrquestadorProgress | null>(null);
  const [ingestionStatuses, setIngestionStatuses] = useState<FileIngestionStatus[]>([]);
  const [pipelineResult, setPipelineResult] = useState<PipelineResult | null>(null);
  const [activity, setActivity] = useState<{ time: string; agent: string; text: string }[]>([]);

  // --- Clasificador de correos (independiente del pipeline CSV) ---
  const [cobranzasLog, setCobranzasLog] = useState<CobranzasLogEntry[]>([]);

  function logActivity(agent: string, text: string) {
    setActivity((prev) => [{ time: nowLabel(), agent, text }, ...prev]);
  }

  function handleFilesSelected(newFiles: File[]) {
    setFiles(newFiles);
  }

  async function processFiles() {
    if (files.length === 0) return;
    setProcessing(true);
    setActivity([]);
    logActivity("Orquestador", `Recibió ${files.length} archivo(s) y arranca el pipeline.`);

    const { result, ingestion } = await runPipeline(files, (p) => {
      setProgress(p);
      logActivity(labelForStage(p.stage), p.message);
    });

    setIngestionStatuses(ingestion.statuses);
    setPipelineResult(result);
    setProcessing(false);
  }

  function labelForStage(stage: OrquestadorStage) {
    const map: Record<OrquestadorStage, string> = {
      ingesta: "Orquestador",
      facturacion: "Facturación",
      cobranzas: "Cobranzas",
      bi: "BI",
      prediccion: "Predicción",
      listo: "Orquestador",
    };
    return map[stage];
  }

  function selectTab(id: string) {
    setTab(id);
    setMenuOpen(false);
  }

  const statuses = computeStatuses(processing, progress?.stage ?? null, pipelineResult);

  const metrics = pipelineResult
    ? {
        facturadoTotal: pipelineResult.bi.totalFacturado,
        ratio: Math.round(pipelineResult.bi.ratioCobradoFacturado),
        periodo: Math.round(pipelineResult.bi.periodoMedioCobroDias),
        anomalias: pipelineResult.facturacion.alerts.length + pipelineResult.cobranzas.alerts.length,
      }
    : { facturadoTotal: 0, ratio: 0, periodo: 0, anomalias: 0 };

  const meta = TAB_META[tab as keyof typeof TAB_META];

  return (
    <div className="app">
      <Sidebar activeTab={tab} onSelect={selectTab} open={menuOpen} />
      {menuOpen && <div className="overlay open" onClick={() => setMenuOpen(false)} />}

      <main className="main">
        <div className="topbar">
          <button className="menu-toggle" aria-label="Abrir menú" onClick={() => setMenuOpen((v) => !v)}>
            <IconMenu />
          </button>
          <div>
            <h1>{meta.title}</h1>
            <p>{meta.sub}</p>
          </div>
          <div className="topbar-actions">
            <button className="btn btn-primary" onClick={processFiles} disabled={processing || files.length === 0}>
              {processing ? "Procesando..." : pipelineResult ? "Reprocesar dataset" : "Procesar dataset"}
            </button>
          </div>
        </div>

        <KpiGrid metrics={metrics} />

        {tab === "panel" && (
          <PanelTab
            statuses={statuses}
            activity={activity}
            onRunCycle={processFiles}
            processing={processing}
            hasFiles={files.length > 0}
            decisiones={pipelineResult?.decisiones ?? []}
            ahorroEstimado={pipelineResult?.ahorroEstimado ?? null}
          />
        )}
        {tab === "facturacion" && <FacturacionTab facturacion={pipelineResult?.facturacion ?? null} />}
        {tab === "cobranzas" && (
          <CobranzasTab
            cobranzas={pipelineResult?.cobranzas ?? null}
            log={cobranzasLog}
            onClassify={(entry) => setCobranzasLog((prev) => [entry, ...prev])}
          />
        )}
        {tab === "bi" && <BiTab bi={pipelineResult?.bi ?? null} prediccion={pipelineResult?.prediccion ?? null} />}
        {tab === "datos" && (
          <DatosTab
            files={files}
            onFilesSelected={handleFilesSelected}
            onProcess={processFiles}
            processing={processing}
            progress={progress}
            ingestionStatuses={ingestionStatuses}
            result={pipelineResult}
          />
        )}
        {tab === "asistente" && <AsistenteTab pipelineResult={pipelineResult} />}
      </main>

      <BottomNav activeTab={tab} onSelect={selectTab} />
    </div>
  );
}
