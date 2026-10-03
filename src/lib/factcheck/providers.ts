// Which AI service runs the fact-check (and scores the News page's reports). It is a setting, not a dependency:
// Groq's API and Anthropic's are both supported, and the rest of the pipeline only sees "give this text, get text
// back". Groq is the one the owner chose (3 October 2026); Anthropic runs only when it is asked for by name, or when
// it is the only key there is.
//
//   FACTCHECK_PROVIDER  "groq" | "anthropic" | "none". Empty: Groq if GROQ_API_KEY is set, else Anthropic if
//                       ANTHROPIC_API_KEY is set, else none (no analysis runs; claims keep the badge their evidence gives).
//   FACTCHECK_MODEL     the model's name at that service. Empty: the default below for the service.

export type Completion = (request: { system: string; user: string }) => Promise<string>;

export type Provider = {
  name: "anthropic" | "groq" | (string & {});
  model: string;
  complete: Completion;
};

/** The service asked us to slow down or was briefly unavailable: worth trying again later (the queue does). */
export class ProviderBusy extends Error {}
/** The service refused the request for a reason that waiting will not fix (a bad key, an unknown model). */
export class ProviderRefused extends Error {}

const DEFAULT_MODEL = { anthropic: "claude-opus-5-5", groq: "openai/gpt-oss-120b" } as const;
const TIMEOUT_MS = 90_000;

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "Prosophic/1.0 (fact-check)", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new ProviderBusy(`could not reach the AI service: ${(error as Error).message}`);
  }
  if (response.status === 429 || response.status >= 500) throw new ProviderBusy(`the AI service answered ${response.status}`);
  if (!response.ok) throw new ProviderRefused(`the AI service refused the request (${response.status})`);
  return response.json();
}

function anthropic(apiKey: string, model: string): Provider {
  return {
    name: "anthropic",
    model,
    async complete({ system, user }) {
      const data = (await post(
        "https://api.anthropic.com/v1/messages",
        { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
        { model, max_tokens: 4000, system, messages: [{ role: "user", content: user }] },
      )) as { content?: { type: string; text?: string }[] };
      return (data.content ?? []).filter((part) => part.type === "text").map((part) => part.text ?? "").join("");
    },
  };
}

function groq(apiKey: string, model: string): Provider {
  return {
    name: "groq",
    model,
    async complete({ system, user }) {
      const data = (await post(
        "https://api.groq.com/openai/v1/chat/completions",
        { Authorization: `Bearer ${apiKey}` },
        { model, temperature: 0, response_format: { type: "json_object" }, messages: [{ role: "system", content: system }, { role: "user", content: user }] },
      )) as { choices?: { message?: { content?: string } }[] };
      return data.choices?.[0]?.message?.content ?? "";
    },
  };
}

/** The configured service, or null when none is (then no analysis runs). */
export function providerFromEnvironment(env: NodeJS.ProcessEnv = process.env): Provider | null {
  const wanted = (env.FACTCHECK_PROVIDER ?? "").trim().toLowerCase();
  if (wanted === "none") return null;
  const model = (env.FACTCHECK_MODEL ?? "").trim();
  if ((wanted === "groq" || !wanted) && env.GROQ_API_KEY) return groq(env.GROQ_API_KEY, model || DEFAULT_MODEL.groq);
  if ((wanted === "anthropic" || !wanted) && env.ANTHROPIC_API_KEY) return anthropic(env.ANTHROPIC_API_KEY, model || DEFAULT_MODEL.anthropic);
  return null;
}
