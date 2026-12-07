// OpenRouter call for one question draft (PRD R-39, R-41, DESIGN 6.3). Server only.
// The key stays in the server environment (OPENROUTER_API_KEY, no NEXT_PUBLIC_ prefix).
import "server-only";

// Free models, tried in order by OpenRouter's `models` fallback (DESIGN 6.3). All three were in the
// public list (GET /api/v1/models) on 2026-11-30 18:00 KST with pricing 0 and text output.
// 1. Gemma 4 31B: 30.7B dense, context 262,144, reasoning off by default (answers without a long think).
// 2. Gemma 4 26B A4B: 25.2B total, context 262,144, reasoning off by default.
// 3. Nemotron 3 Ultra: 550B total, context 1,000,000, another vendor. Reasoning is on by default,
//    so it may hit the 45 s limit and comes last.
// Three entries as before: the docs do not state a maximum for `models`.
export const AI_MODELS = [
  "google/gemma-4-31b-it:free",
  "google/gemma-4-26b-a4b-it:free",
  "nvidia/nemotron-3-ultra-550b-a55b:free",
];

const API = "https://openrouter.ai/api/v1";
// Statuses read as "the chosen models cannot be used" (OpenRouter errors doc: 400 invalid params,
// 404 the requested model does not exist, 503 no available model provider). They trigger the list lookup.
const MODEL_GONE = [400, 404, 503];

export type Draft = {
  body: string; choices: [string, string, string, string]; correct: number;
  criterion: string; evidence: string; evidence_source: string;
};

const SYSTEM = [
  "너는 퀴즈 문항 초안을 만드는 도우미다. 사용자가 준 자료만 근거로 4지선다 문항 1개를 만든다.",
  "반드시 JSON 객체 1개만 출력한다. 다른 글은 쓰지 않는다.",
  '키: "body"(질문), "choices"(서로 다른 선택지 4개의 배열), "correct"(정답 번호 1~4),',
  '"criterion"(질문에 가장, 최초, 최고, 제일, 최대, 최소가 있으면 무엇으로 언제 기준인지, 없으면 빈 글),',
  '"evidence"(자료에서 글자 그대로 따온 문장 1개), "evidence_source"(자료의 출처를 알 수 있으면 적고, 모르면 빈 글).',
].join("\n");

function toDraft(o: unknown): Draft | null {
  if (typeof o !== "object" || o === null) return null;
  const r = o as Record<string, unknown>;
  const choices = Array.isArray(r.choices) ? r.choices.map((c: unknown) => String(c ?? "")) : [];
  const correct = Number(r.correct);
  if (typeof r.body !== "string" || choices.length !== 4 || !(correct >= 1 && correct <= 4)) return null;
  return {
    body: r.body, choices: choices as Draft["choices"], correct,
    criterion: String(r.criterion ?? ""), evidence: String(r.evidence ?? ""), evidence_source: String(r.evidence_source ?? ""),
  };
}

// Reads the first JSON object that has the draft's shape. Models may wrap it in a code fence, put prose
// around it, or put a <think>…</think> block before it, so every "{" is tried up to its matching "}".
function parseDraft(text: string): Draft {
  const t = text.replace(/<think>[\s\S]*?(<\/think>|$)/gi, "");
  for (let start = t.indexOf("{"); start !== -1; start = t.indexOf("{", start + 1)) {
    let depth = 0;
    let inString = false;
    for (let i = start; i < t.length; i++) {
      const c = t[i];
      if (inString) {
        if (c === "\\") i++;
        else if (c === '"') inString = false;
      } else if (c === '"') inString = true;
      else if (c === "{") depth++;
      else if (c === "}" && --depth === 0) {
        try {
          const draft = toDraft(JSON.parse(t.slice(start, i + 1)));
          if (draft) return draft;
        } catch {
          // not JSON from this "{": try the next one
        }
        break;
      }
    }
  }
  throw new Error("format");
}

// One line per call for `vercel logs` (DESIGN 6.3): model, HTTP status, first 300 chars of the error
// body, ms, timeout. On failure `model` is the requested list unless the response names the model
// (OpenRouter tries the list inside one request). Never the key, the request headers or the request body.
async function callModels(models: string[], source: string, key: string, signal: AbortSignal): Promise<Draft> {
  const started = Date.now();
  let model = models.join(",");
  let status: number | "none" = "none";
  let detail = "";
  try {
    const res = await fetch(`${API}/chat/completions`, {
      method: "POST",
      signal,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        models,
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: `자료:\n${source}` },
        ],
        temperature: 0.4,
      }),
    });
    status = res.status;
    if (!res.ok) {
      detail = await res.text().catch(() => "");
      throw new Error(`http-${res.status}`);
    }
    const data = await res.json();
    if (typeof data?.model === "string") model = data.model.slice(0, 100);
    // An error can also come in the body of a 200 response (OpenRouter errors doc).
    const bodyError = data?.error ?? data?.choices?.[0]?.error;
    if (bodyError) {
      detail = JSON.stringify(bodyError);
      throw new Error(`http-${Number(bodyError.code) || 502}`);
    }
    const text = data?.choices?.[0]?.message?.content;
    detail = JSON.stringify({ finish_reason: data?.choices?.[0]?.finish_reason, content: text });
    if (typeof text !== "string") throw new Error("format");
    const draft = parseDraft(text);
    console.log(`ai draft: ok model=${model} ms=${Date.now() - started}`);
    return draft;
  } catch (e) {
    const error = e instanceof Error ? `${e.name}:${e.message}`.slice(0, 100) : "unknown";
    console.error(
      `ai draft: fail model=${model} status=${status} ms=${Date.now() - started} timeout=${signal.aborted}`
      + ` error=${JSON.stringify(error)} body=${JSON.stringify(detail.slice(0, 300))}`,
    );
    throw e;
  }
}

// TEMPORARY (cause study 1, reverted after one run): calls each model of AI_MODELS alone with the same
// messages and logs one line per model, so that the error of a model that the `models` fallback skips
// becomes visible. Called by the route handler before requestDraft. Never throws; never logs the key,
// the request headers, the source or the answer text.
export async function probeModels(source: string): Promise<void> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return;
  await Promise.all(AI_MODELS.map(async (name) => {
    const started = Date.now();
    let status: number | "none" = "none";
    let provider = "-";
    let error = "";
    let detail = "";
    let limits = "";
    try {
      const res = await fetch(`${API}/chat/completions`, {
        method: "POST",
        signal: AbortSignal.timeout(12_000),
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: name,
          messages: [
            { role: "system", content: SYSTEM },
            { role: "user", content: `자료:\n${source}` },
          ],
          temperature: 0.4,
          max_tokens: 32,
        }),
      });
      status = res.status;
      limits = ["x-ratelimit-limit", "x-ratelimit-remaining", "x-ratelimit-reset", "retry-after"]
        .filter((h) => res.headers.get(h) !== null).map((h) => ` ${h}=${res.headers.get(h)}`).join("");
      if (!res.ok) {
        detail = await res.text().catch(() => "");
      } else {
        const data = await res.json();
        if (typeof data?.provider === "string") provider = data.provider.slice(0, 60);
        const bodyError = data?.error ?? data?.choices?.[0]?.error;
        detail = bodyError ? JSON.stringify(bodyError) : JSON.stringify({ finish_reason: data?.choices?.[0]?.finish_reason, model: data?.model });
      }
    } catch (e) {
      error = e instanceof Error ? `${e.name}:${e.message}`.slice(0, 100) : "unknown";
    }
    console.log(
      `ai draft: probe model=${name} status=${status} ms=${Date.now() - started} provider=${provider}`
      + ` error=${JSON.stringify(error)} body=${JSON.stringify(detail.slice(0, 400))}${limits}`,
    );
  }));
}

type Listed = {
  id?: unknown; context_length?: unknown; pricing?: Record<string, unknown> | null;
  architecture?: { input_modalities?: unknown; output_modalities?: unknown } | null;
  reasoning?: { mandatory?: unknown; default_enabled?: unknown } | null;
};

// Up to 3 models from the public list: id ends with ":free", every price is 0, text in, text only out.
// Models of AI_MODELS still listed keep their order and come first; if all of them are listed (they
// failed for another reason) only the others are taken. The others: reasoning off by default, then
// reasoning on, then reasoning mandatory; within a group the larger context first.
function pickFreeModels(list: Listed[]): string[] {
  const free = list.filter((m) => {
    const prices = Object.values(m.pricing ?? {});
    const input = m.architecture?.input_modalities;
    const output = m.architecture?.output_modalities;
    return typeof m.id === "string" && m.id.endsWith(":free")
      && prices.length > 0 && prices.every((p) => parseFloat(String(p)) === 0)
      && Array.isArray(input) && input.includes("text")
      && Array.isArray(output) && output.length === 1 && output[0] === "text";
  });
  const ids = free.map((m) => m.id as string);
  const kept = AI_MODELS.filter((id) => ids.includes(id));
  const rank = (m: Listed) => (m.reasoning?.mandatory === true ? 2 : m.reasoning?.default_enabled === true ? 1 : 0);
  const others = free
    .filter((m) => !AI_MODELS.includes(m.id as string))
    .sort((a, b) => rank(a) - rank(b) || Number(b.context_length ?? 0) - Number(a.context_length ?? 0))
    .map((m) => m.id as string);
  return (kept.length === AI_MODELS.length ? others : [...kept, ...others]).slice(0, 3);
}

// One 45 s limit covers the first call, the list lookup (5 s at most) and the second call.
export async function requestDraft(source: string): Promise<Draft> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("no-key");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45_000);
  try {
    try {
      return await callModels(AI_MODELS, source, key, controller.signal);
    } catch (e) {
      const status = e instanceof Error ? Number(/^http-(\d+)$/.exec(e.message)?.[1]) : NaN;
      if (!MODEL_GONE.includes(status)) throw e;
      let models: string[];
      try {
        const res = await fetch(`${API}/models`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5_000)]) });
        if (!res.ok) throw e;
        const list = (await res.json())?.data;
        models = pickFreeModels(Array.isArray(list) ? list : []);
      } catch {
        if (controller.signal.aborted) throw new DOMException("aborted", "AbortError");
        throw e;
      }
      if (models.length === 0) throw new Error("no-model");
      console.warn(`ai draft: http-${status}, fallback models`, models.join(", "));
      return await callModels(models, source, key, controller.signal);
    }
  } finally {
    clearTimeout(timer);
  }
}

// Short reason for `result` (the OpenRouter error body is never passed to the screen, DESIGN 6.3).
export function failureReason(e: unknown): string {
  const m = e instanceof Error ? e.message : "";
  const status = Number(/^http-(\d+)$/.exec(m)?.[1]);
  if (m === "no-model" || MODEL_GONE.includes(status)) return "쓸 수 있는 AI 모델이 없음";
  if (status === 401 || status === 403) return "AI 서비스의 인증에 실패함";
  if (status === 429 || status === 402) return "AI 서비스의 호출 한도에 걸림";
  if (m === "no-key") return "AI 서비스가 설정되지 않음";
  if (m === "format" || e instanceof SyntaxError) return "AI 응답의 형식이 틀림";
  if (e instanceof Error && e.name === "AbortError") return "AI 응답이 늦음";
  return "AI 서비스에 연결하지 못함";
}
