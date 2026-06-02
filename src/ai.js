// GPT/Claude 연동 구조
// - 환경변수에 API 키가 있으면 실제 API 호출
// - 없으면 mock 응답을 돌려주어 키 없이도 전체 흐름 시연 가능
// 필요 환경변수: OPENAI_API_KEY / ANTHROPIC_API_KEY

const DEFAULTS = {
  gpt: { model: 'gpt-4o-mini' },
  claude: { model: 'claude-sonnet-4-6' },
};

function renderTemplate(template, vars = {}) {
  return String(template || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) =>
    vars[k] != null ? String(vars[k]) : `{{${k}}}`
  );
}

async function callOpenAI({ model, system, user }) {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: model || DEFAULTS.gpt.model,
      messages: [
        ...(system ? [{ role: 'system', content: system }] : []),
        { role: 'user', content: user },
      ],
      temperature: 0.7,
    }),
  });
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${await res.text()}`);
  const json = await res.json();
  return json.choices?.[0]?.message?.content ?? '';
}

async function callAnthropic({ model, system, user }) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: model || DEFAULTS.claude.model,
      max_tokens: 1500,
      ...(system ? { system } : {}),
      messages: [{ role: 'user', content: user }],
    }),
  });
  if (!res.ok) throw new Error(`Anthropic ${res.status}: ${await res.text()}`);
  const json = await res.json();
  return json.content?.map((b) => b.text).join('\n') ?? '';
}

function mockResponse({ provider, model, system, user }) {
  return [
    `※ [MOCK 응답] ${provider.toUpperCase()} (${model}) — API 키가 설정되지 않아 시뮬레이션된 결과입니다.`,
    '',
    '─── 생성된 유튜브 쇼츠 대본 초안 ───',
    '[훅] 0~3초: 시청자의 시선을 잡는 강력한 한 문장',
    '[전개] 핵심 정보 3가지를 빠르게 전달',
    '[마무리] 구독 유도 CTA',
    '',
    `(system 지시 요약: ${(system || '없음').slice(0, 80)})`,
    `(요청 내용 요약: ${(user || '').slice(0, 120)})`,
  ].join('\n');
}

/**
 * AI 텍스트 생성 통합 진입점
 * @returns {Promise<{output:string, status:'done'|'mock'|'error', provider:string, model:string}>}
 */
export async function generate({ provider = 'gpt', model, systemPrompt, userTemplate, vars }) {
  const user = renderTemplate(userTemplate, vars);
  const system = systemPrompt || '';
  const usedModel = model || DEFAULTS[provider]?.model || 'unknown';

  const hasKey =
    (provider === 'gpt' && process.env.OPENAI_API_KEY) ||
    (provider === 'claude' && process.env.ANTHROPIC_API_KEY);

  if (!hasKey) {
    return {
      output: mockResponse({ provider, model: usedModel, system, user }),
      status: 'mock',
      provider,
      model: usedModel,
    };
  }

  try {
    const output =
      provider === 'claude'
        ? await callAnthropic({ model: usedModel, system, user })
        : await callOpenAI({ model: usedModel, system, user });
    return { output, status: 'done', provider, model: usedModel };
  } catch (err) {
    return { output: `오류: ${err.message}`, status: 'error', provider, model: usedModel };
  }
}

export const aiConfig = () => ({
  gpt: { enabled: !!process.env.OPENAI_API_KEY, defaultModel: DEFAULTS.gpt.model },
  claude: { enabled: !!process.env.ANTHROPIC_API_KEY, defaultModel: DEFAULTS.claude.model },
});
