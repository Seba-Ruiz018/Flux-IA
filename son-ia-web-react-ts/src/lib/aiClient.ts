// ---------------------------------------------------------------------------
// Cliente real de IA (Anthropic Messages API).
//
// Esto reemplaza la simulación de "IA" que existía antes (matching de
// palabras clave en data.js). Acá sí hay un modelo de lenguaje real
// razonando sobre el texto: se le manda el correo/pregunta y devuelve una
// clasificación o respuesta con su propio criterio, no un if/else.
//
// Requiere una API key en VITE_ANTHROPIC_API_KEY (ver .env.example).
// Si no hay key configurada, todas las funciones devuelven
// `disponible: false` y quien las llama debe caer de vuelta al modo
// determinista (ver classifyEmailKeywords en data.js) — así el resto del
// dashboard sigue funcionando sin key, pero queda explícito en la UI que
// esa clasificación NO es IA real.
// ---------------------------------------------------------------------------

const API_URL = "https://api.anthropic.com/v1/messages";

function getApiKey(): string | undefined {
  return import.meta.env.VITE_ANTHROPIC_API_KEY as string | undefined;
}

function getModel(): string {
  return (import.meta.env.VITE_ANTHROPIC_MODEL as string | undefined) || "claude-sonnet-5";
}

export function isAiConfigured(): boolean {
  return !!getApiKey();
}

export interface ClaudeMessage {
  role: "user" | "assistant";
  content: string;
}

interface RawApiResponse {
  content?: { type: string; text?: string }[];
  error?: { message?: string };
}

/**
 * Llamada genérica al endpoint de Messages. Lanza si no hay key configurada
 * o si la API devuelve un error — quien llama decide cómo degradar.
 */
export async function callClaude(
  messages: ClaudeMessage[],
  system?: string,
  maxTokens = 1024
): Promise<string> {
  const apiKey = getApiKey();
  if (!apiKey) {
    throw new Error("VITE_ANTHROPIC_API_KEY no está configurada (.env)");
  }

  const response = await fetch(API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model: getModel(),
      max_tokens: maxTokens,
      system,
      messages,
    }),
  });

  const data: RawApiResponse = await response.json();

  if (!response.ok) {
    throw new Error(data.error?.message || `Error de la API de Anthropic (HTTP ${response.status})`);
  }

  const text = (data.content ?? [])
    .filter((block) => block.type === "text" && block.text)
    .map((block) => block.text)
    .join("\n")
    .trim();

  if (!text) throw new Error("La API respondió sin contenido de texto");
  return text;
}

/** Extrae el primer objeto JSON de una respuesta, tolerando ```json fences. */
function extractJson<T>(raw: string): T {
  const cleaned = raw.replace(/```json/gi, "").replace(/```/g, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("Respuesta sin JSON válido");
  return JSON.parse(cleaned.slice(start, end + 1)) as T;
}

// --- Clasificador de correos de cobranza (IA real) --------------------------

export type CategoriaCorreo = "promesa" | "reclamo" | "confirmado" | "otro";

export interface ClasificacionIA {
  cat: CategoriaCorreo;
  confianza: number; // 0-1
  razon: string;
  urgente: boolean;
  fuente: "ia";
}

const CLASIFICADOR_SYSTEM = `Eres el agente de cobranzas de una operadora de telecomunicaciones B2B en Perú.
Tu tarea es clasificar correos de clientes sobre facturas pendientes en exactamente una de estas 4 categorías:
- "promesa": el cliente se compromete a pagar en el futuro (con o sin fecha).
- "reclamo": el cliente disputa el monto, el servicio, o pide revisión antes de pagar.
- "confirmado": el cliente ya pagó y adjunta/menciona comprobante.
- "otro": no encaja claramente en las anteriores, o es ambiguo/silencio administrativo.

Responde SOLO con un objeto JSON, sin texto antes ni después, con esta forma exacta:
{"cat": "promesa|reclamo|confirmado|otro", "confianza": 0.0-1.0, "razon": "explicación breve en español, máx 25 palabras", "urgente": true|false}

"urgente" es true si el correo sugiere riesgo de impago, molestia fuerte del cliente, o requiere respuesta en menos de 24h.`;

export async function classifyEmailAI(texto: string): Promise<ClasificacionIA> {
  const raw = await callClaude(
    [{ role: "user", content: texto }],
    CLASIFICADOR_SYSTEM,
    300
  );
  const parsed = extractJson<{ cat: string; confianza: number; razon: string; urgente: boolean }>(raw);
  const cat: CategoriaCorreo = ["promesa", "reclamo", "confirmado", "otro"].includes(parsed.cat)
    ? (parsed.cat as CategoriaCorreo)
    : "otro";
  return {
    cat,
    confianza: Math.max(0, Math.min(1, Number(parsed.confianza) || 0)),
    razon: parsed.razon || "",
    urgente: !!parsed.urgente,
    fuente: "ia",
  };
}

// --- Asistente conversacional (IA real, con contexto del dataset) -----------

const ASISTENTE_SYSTEM = `Eres el asistente de gestión del ciclo del ingreso (facturación → cobranzas → BI)
de SON-IA, para el equipo de Integratel Perú (Movistar). Respondes en español, en tono profesional
y directo, preguntas de negocio sobre el estado de facturación, cobranza y KPIs.

Se te entrega un resumen JSON del último ciclo procesado por el pipeline (agentes de Facturación,
Cobranzas y BI, ya corridos sobre datos reales). Usa SOLO esos datos para responder — no inventes
cifras que no estén en el resumen. Si la pregunta requiere un dato que no está en el resumen
(por ejemplo el detalle de una factura puntual fuera del top-N incluido), dilo explícitamente y
sugiere en qué pestaña del dashboard se podría revisar (Facturación, Cobranzas, BI, Datos).
Sé conciso: respuestas de 2 a 6 líneas salvo que te pidan detalle.`;

export async function askAssistant(
  pregunta: string,
  contextoResumen: unknown,
  historial: ClaudeMessage[]
): Promise<string> {
  const contextMessage: ClaudeMessage = {
    role: "user",
    content: `Resumen del último ciclo procesado (JSON):\n${JSON.stringify(contextoResumen)}\n\nA partir de ahora respondo preguntas sobre este resumen.`,
  };
  const ack: ClaudeMessage = {
    role: "assistant",
    content: "Entendido, tengo el resumen del ciclo. ¿Qué necesitas saber?",
  };

  const messages: ClaudeMessage[] = [contextMessage, ack, ...historial, { role: "user", content: pregunta }];
  return callClaude(messages, ASISTENTE_SYSTEM, 700);
}
