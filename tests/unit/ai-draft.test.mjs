// 2026-11-30 18:03 KST
// Unit tests for src/lib/ai/draft.ts with a fake fetch (DESIGN 6.3, PRD R-39, R-41). No key, no network.
// Run: node --conditions=react-server --test tests/unit/ai-draft.test.mjs
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { AI_MODELS, failureReason, requestDraft } from "../../src/lib/ai/draft.ts";

const DRAFT = {
  body: "지구의 위성은 무엇인가?", choices: ["달", "화성", "금성", "태양"], correct: 1,
  criterion: "", evidence: "지구의 위성은 달이다.", evidence_source: "",
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const completion = (content, model = AI_MODELS[0]) => json({ model, choices: [{ message: { content } }] });
const listed = (id, extra = {}) => ({
  id, context_length: 1000, pricing: { prompt: "0", completion: "0" },
  architecture: { input_modalities: ["text"], output_modalities: ["text"] }, ...extra,
});

// Replaces fetch: `chat` answers the chat calls in order, `list` answers GET /models.
let calls;
function fakeFetch({ chat, list }) {
  calls = [];
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    calls.push({ url: u, models: init?.body ? JSON.parse(init.body).models : undefined });
    if (u.endsWith("/models")) return list();
    return chat.shift()();
  };
}
const chatCalls = () => calls.filter((c) => c.url.endsWith("/chat/completions"));
const reasonOf = async () => {
  try {
    await requestDraft("지구의 위성은 달이다.");
  } catch (e) {
    return failureReason(e);
  }
  return "성공";
};

const realFetch = globalThis.fetch;
const quiet = { log: console.log, warn: console.warn, error: console.error };
beforeEach(() => {
  process.env.OPENROUTER_API_KEY = "test-key";
  console.log = console.warn = console.error = () => {};
});
afterEach(() => {
  globalThis.fetch = realFetch;
  Object.assign(console, quiet);
});

test("1. 정한 모델이 성공하면 초안을 돌려줌", async () => {
  fakeFetch({ chat: [() => completion(JSON.stringify(DRAFT))] });
  assert.deepEqual(await requestDraft("지구의 위성은 달이다."), DRAFT);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].models, AI_MODELS);
});

test("2. 정한 모델이 「모델 없음」 오류면 목록을 받아 무료 글 모델로 다시 부름", async () => {
  for (const status of [404, 400, 503]) {
    fakeFetch({
      chat: [() => json({ error: { code: status, message: "secret upstream text" } }, status), () => completion(JSON.stringify(DRAFT), "a/new:free")],
      list: () => json({ data: [
        listed("a/mandatory:free", { context_length: 9000, reasoning: { mandatory: true } }),
        listed("a/thinks:free", { context_length: 8000, reasoning: { mandatory: false, default_enabled: true } }),
        listed("a/small:free", { context_length: 100 }),
        listed("a/new:free", { context_length: 5000 }),
        listed(AI_MODELS[1]),
        listed("a/paid", { pricing: { prompt: "0.000001", completion: "0.000002" } }),
        listed("a/audio:free", { architecture: { input_modalities: ["text"], output_modalities: ["text", "audio"] } }),
      ] }),
    });
    assert.deepEqual(await requestDraft("지구의 위성은 달이다."), DRAFT);
    assert.equal(calls.length, 3);
    // still-listed AI_MODELS entry first, then reasoning-off models by context length; 3 at most
    assert.deepEqual(chatCalls()[1].models, [AI_MODELS[1], "a/new:free", "a/small:free"]);
  }
});

test("2-1. 정한 모델이 목록에 모두 있는데 실패했으면 다른 무료 글 모델을 부름", async () => {
  fakeFetch({
    chat: [() => json({}, 404), () => completion(JSON.stringify(DRAFT))],
    list: () => json({ data: [...AI_MODELS.map((id) => listed(id)), listed("a/other:free")] }),
  });
  await requestDraft("지구의 위성은 달이다.");
  assert.deepEqual(chatCalls()[1].models, ["a/other:free"]);
});

test("3. 목록에 무료 글 모델이 없으면 「쓸 수 있는 AI 모델이 없음」", async () => {
  fakeFetch({ chat: [() => json({}, 404)], list: () => json({ data: [] }) });
  assert.equal(await reasonOf(), "쓸 수 있는 AI 모델이 없음");
  assert.equal(chatCalls().length, 1);
  // the list itself cannot be read, or the second call says "no model" again: same message
  fakeFetch({ chat: [() => json({}, 404)], list: () => json({}, 500) });
  assert.equal(await reasonOf(), "쓸 수 있는 AI 모델이 없음");
  fakeFetch({ chat: [() => json({}, 404), () => json({}, 404)], list: () => json({ data: [listed("a/new:free")] }) });
  assert.equal(await reasonOf(), "쓸 수 있는 AI 모델이 없음");
  assert.equal(chatCalls().length, 2);
});

test("4. 401과 403이면 인증 실패의 글, 목록을 받지 않음", async () => {
  for (const status of [401, 403]) {
    fakeFetch({ chat: [() => json({ error: { code: status, message: "No auth credentials found" } }, status)] });
    assert.equal(await reasonOf(), "AI 서비스의 인증에 실패함");
    assert.equal(calls.length, 1);
  }
});

test("5. 429와 402면 한도의 글, 200 본문의 오류도 같음", async () => {
  for (const status of [429, 402]) {
    fakeFetch({ chat: [() => json({}, status)] });
    assert.equal(await reasonOf(), "AI 서비스의 호출 한도에 걸림");
    assert.equal(calls.length, 1);
  }
  fakeFetch({ chat: [() => json({ error: { code: 429, message: "rate" } }, 200)] });
  assert.equal(await reasonOf(), "AI 서비스의 호출 한도에 걸림");
});

test("6. 응답이 JSON이 아니거나 문항의 꼴이 아니면 형식의 글", async () => {
  for (const content of ["문항을 만들 수 없습니다.", '{"body": "선택지가 없음"}', JSON.stringify({ ...DRAFT, correct: 5 })]) {
    fakeFetch({ chat: [() => completion(content)] });
    assert.equal(await reasonOf(), "AI 응답의 형식이 틀림");
  }
  fakeFetch({ chat: [() => json({ choices: [{ message: { content: null, reasoning: "..." } }] })] });
  assert.equal(await reasonOf(), "AI 응답의 형식이 틀림");
  fakeFetch({ chat: [() => new Response("<html>", { status: 200 })] });
  assert.equal(await reasonOf(), "AI 응답의 형식이 틀림");
});

test("7. 유료 모델만 있는 목록에서는 유료 모델을 고르지 않음", async () => {
  fakeFetch({
    chat: [() => json({}, 404)],
    list: () => json({ data: [
      listed("a/paid", { pricing: { prompt: "0.000001", completion: "0.000002" } }),
      listed("a/half:free", { pricing: { prompt: "0", completion: "0.000002" } }),
      listed("a/noprice:free", { pricing: {} }),
      listed("a/zero-without-suffix"),
    ] }),
  });
  assert.equal(await reasonOf(), "쓸 수 있는 AI 모델이 없음");
  assert.equal(chatCalls().length, 1);
});

test("8. JSON 앞뒤의 글, 코드 울타리, <think> 표시가 있어도 초안을 읽음", async () => {
  const j = JSON.stringify(DRAFT);
  for (const content of [
    "```json\n" + j + "\n```",
    "다음은 문항입니다.\n" + j + "\n도움이 되었기를 바랍니다 :}",
    '<think>키는 {"body": ...} 꼴로 쓴다. {예: 1}</think>\n' + j,
    "형식은 {키: 값}입니다.\n" + j,
    JSON.stringify({ ...DRAFT, correct: "1", body: '중괄호 } 와 따옴표 " 가 든 질문' }),
  ]) {
    fakeFetch({ chat: [() => completion(content)] });
    const draft = await requestDraft("지구의 위성은 달이다.");
    assert.equal(draft.correct, 1);
    assert.deepEqual(draft.choices, DRAFT.choices);
  }
});

test("9. 실패 이유의 글에 OpenRouter의 오류 본문이 들어가지 않고, 키가 없으면 부르지 않음", async () => {
  fakeFetch({ chat: [() => json({ error: { code: 500, message: "secret upstream text" } }, 500)] });
  assert.equal(await reasonOf(), "AI 서비스에 연결하지 못함");
  delete process.env.OPENROUTER_API_KEY;
  fakeFetch({ chat: [] });
  assert.equal(await reasonOf(), "AI 서비스가 설정되지 않음");
  assert.equal(calls.length, 0);
});
