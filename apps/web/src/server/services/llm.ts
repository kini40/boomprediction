/** The one place that talks to Claude, so every feature shares its settings, refusal handling and test double. */
import Anthropic from '@anthropic-ai/sdk';
import { config } from '../env';

// Built on first use: the key is only known once the Worker has its environment.
let claude: Anthropic | null = null;
let override: Anthropic | null | undefined;
/** Tests inject a fake client; `undefined` goes back to the configured one. */
export const setAiClient = (client: Anthropic | null | undefined) => { override = client; };
export const aiClient = (): Anthropic | null =>
  override !== undefined ? override : config.ANTHROPIC_API_KEY ? (claude ??= new Anthropic({ apiKey: config.ANTHROPIC_API_KEY })) : null;

export interface TokensUsed { input: number; output: number }

/**
 * Server-side refusal fallback, for the models that offer it. Haiku has none, and the request is refused if it asks
 * for one, so a Haiku refusal simply ends the answer (every caller already handles that).
 */
export const fallbackOptions = (model: string) =>
  model.startsWith('claude-haiku') ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const };

/**
 * One question, one answer (no tools). With `schema` the answer is JSON of that shape. Null when there is no key, the
 * model declines, the answer is cut off or the request fails: every caller has a plain fallback.
 */
export async function complete(opts: { system: string; prompt: string; schema?: Record<string, unknown> }): Promise<{ text: string; used: TokensUsed } | null> {
  const ai = aiClient();
  if (!ai) return null;
  try {
    const res = await ai.beta.messages.create({
      model: config.AI_MODEL,
      max_tokens: 4000,
      ...fallbackOptions(config.AI_MODEL),
      output_config: { effort: 'low', ...(opts.schema ? { format: { type: 'json_schema' as const, schema: opts.schema } } : {}) },
      system: opts.system,
      messages: [{ role: 'user', content: opts.prompt }],
    }, { timeout: 30_000 });
    if (res.stop_reason === 'refusal' || res.stop_reason === 'max_tokens') return null;
    const text = res.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text').map((b) => b.text).join('').trim();
    return text ? { text, used: { input: res.usage.input_tokens, output: res.usage.output_tokens } } : null;
  } catch (e) {
    console.error('[ai] Claude request failed:', (e as Error).message);
    return null;
  }
}

const numbers = (s: string) => s.match(/\d+(?:\.\d+)?/g) ?? [];
const PROMISE = /(?<!\b(?:no|not|never) )\b(guaranteed|sure (?:thing|bet|win)|safe(?:st)? (?:bet|pick)|banker|can(?:no|')t lose|risk[- ]free)\b/i;

/** Why written text may not be shown next to `facts`, or null when it may: it must not add figures or promise anything. */
export function unsupportedClaim(text: string, facts: string): string | null {
  const known = new Set(numbers(facts));
  const made = numbers(text).find((n) => !known.has(n));
  if (made !== undefined) return `a figure that is not in the data (${made})`;
  const promise = PROMISE.exec(text);
  return promise ? `a promise ("${promise[0]}")` : null;
}

const NARRATOR = `You write short assessments for BlastPredict, a football prediction app, from the data you are given.

Rules:
- Use only the facts in the message. Never add a probability, score, date, injury, line-up, price or statistic that is not there, and do not calculate new numbers.
- Keep the model's estimates and recorded results apart: an estimate is not something that happened.
- Say what is missing when it matters to the judgement.
- Nothing is certain: never call anything safe or guaranteed, and do not tell anyone to bet.
- Plain text only, no markdown. At most 150 words.`;

export interface Written { text: string; source: 'claude' | 'rules'; used?: TokensUsed }

/** Claude's reading of `facts`, or `fallback` (built from the same facts) when that is not available or not trustworthy. */
export async function narrate(task: string, facts: string, fallback: string): Promise<Written> {
  const out = await complete({ system: NARRATOR, prompt: `${task}\n\nDATA\n${facts}` });
  if (!out) return { text: fallback, source: 'rules' };
  const problem = unsupportedClaim(out.text, facts);
  if (problem) {
    console.error(`[ai] written assessment rejected: it contained ${problem}`);
    return { text: fallback, source: 'rules', used: out.used };
  }
  return { text: out.text, source: 'claude', used: out.used };
}
