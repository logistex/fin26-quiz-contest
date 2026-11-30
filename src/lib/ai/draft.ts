// OpenRouter call for one question draft (PRD R-39, R-41, DESIGN 6.3). Server only.
// The key stays in the server environment (OPENROUTER_API_KEY, no NEXT_PUBLIC_ prefix).
import "server-only";

// Free models, tried in order by OpenRouter's `models` fallback. Chosen in P-09; availability
// of free models changes, so P-10 checks a real call on the deployed app.
export const AI_MODELS = [
  "meta-llama/llama-3.3-70b-instruct:free",
  "google/gemma-3-27b-it:free",
  "mistralai/mistral-small-3.2-24b-instruct:free",
];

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

function parseDraft(text: string): Draft {
  const json = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  const start = json.indexOf("{");
  const end = json.lastIndexOf("}");
  const o = JSON.parse(json.slice(start, end + 1));
  const choices = Array.isArray(o.choices) ? o.choices.map((c: unknown) => String(c ?? "")) : [];
  const correct = Number(o.correct);
  if (typeof o.body !== "string" || choices.length !== 4 || !(correct >= 1 && correct <= 4)) {
    throw new Error("format");
  }
  return {
    body: o.body, choices: choices as Draft["choices"], correct,
    criterion: String(o.criterion ?? ""), evidence: String(o.evidence ?? ""), evidence_source: String(o.evidence_source ?? ""),
  };
}

export async function requestDraft(source: string): Promise<Draft> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("no-key");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45_000);
  try {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        models: AI_MODELS,
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: `자료:\n${source}` },
        ],
        temperature: 0.4,
      }),
    });
    if (res.status === 429) throw new Error("rate");
    if (!res.ok) throw new Error(`http-${res.status}`);
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content;
    if (typeof text !== "string") throw new Error("format");
    return parseDraft(text);
  } finally {
    clearTimeout(timer);
  }
}

// Short reason for `result` (the OpenRouter error body is never passed through, DESIGN 6.3).
export function failureReason(e: unknown): string {
  const m = e instanceof Error ? e.message : "";
  if (m === "rate") return "AI 서비스의 호출 한도에 걸림";
  if (m === "no-key") return "AI 서비스가 설정되지 않음";
  if (m === "format" || e instanceof SyntaxError) return "AI 응답의 형식이 틀림";
  if (e instanceof Error && e.name === "AbortError") return "AI 응답이 늦음";
  return "AI 서비스에 연결하지 못함";
}
