import { generateText, Output } from "ai";
import type { z } from "zod";

// One wrapper for every model call. Calls go through Vercel AI Gateway (AI SDK provider/model strings).
// If no gateway credentials exist, or the call fails, return null so the caller uses its deterministic fallback.
export const MODEL = process.env.LT_MODEL || "anthropic/claude-sonnet-5.5";

export function llmAvailable() {
  return Boolean(process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN);
}

export async function llmObject<T>(schema: z.ZodType<T>, system: string, prompt: string): Promise<T | null> {
  if (!llmAvailable()) return null;
  try {
    const { output } = await generateText({ model: MODEL, system, prompt, output: Output.object({ schema }) });
    return output as T;
  } catch (e) {
    console.warn("[llm] falling back:", (e as Error).message);
    return null;
  }
}

export async function llmText(system: string, prompt: string): Promise<string | null> {
  if (!llmAvailable()) return null;
  try {
    const { text } = await generateText({ model: MODEL, system, prompt });
    return text;
  } catch (e) {
    console.warn("[llm] falling back:", (e as Error).message);
    return null;
  }
}
