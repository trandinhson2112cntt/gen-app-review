import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import type { z } from "zod";
import { PROVIDERS, type Provider } from "./ai-providers";

export class AiError extends Error {
  constructor(
    message: string,
    public status = 500,
  ) {
    super(message);
  }
}

export interface AiConfig {
  provider: Provider;
  apiKey: string;
  model: string;
}

/**
 * Bring-your-own-key: the browser sends x-ai-provider / x-ai-key / x-ai-model on each request.
 * The key is used for that request only — never stored or logged.
 * If the user sends no key, an optional server key (ANTHROPIC_API_KEY / OPENAI_API_KEY) is used.
 */
export function aiConfigFrom(req: Request): AiConfig {
  const p = req.headers.get("x-ai-provider");
  const provider: Provider = p === "openai" ? "openai" : "anthropic";
  const userKey = req.headers.get("x-ai-key")?.trim() || "";
  const serverKey = provider === "openai" ? process.env.OPENAI_API_KEY : process.env.ANTHROPIC_API_KEY;
  const apiKey = userKey || serverKey || "";
  if (!apiKey) {
    throw new AiError(`Chưa có API key cho ${PROVIDERS[provider].label}. Nhập key của bạn ở mục "AI của bạn" phía trên.`, 401);
  }
  const model = req.headers.get("x-ai-model")?.trim() || PROVIDERS[provider].defaultModel;
  if (!/^[\w.\-:]{1,80}$/.test(model)) throw new AiError("Tên model không hợp lệ.", 400);
  return { provider, apiKey, model };
}

/** One structured-output call to whichever provider the user picked. */
export async function generateStructured<T extends z.ZodType>(
  cfg: AiConfig,
  opts: { system: string; user: string; schema: T; name: string; maxTokens?: number },
): Promise<z.infer<T>> {
  try {
    if (cfg.provider === "openai") {
      const client = new OpenAI({ apiKey: cfg.apiKey });
      const res = await client.responses.parse({
        model: cfg.model,
        instructions: opts.system,
        input: opts.user,
        max_output_tokens: opts.maxTokens ?? 16000,
        text: { format: zodTextFormat(opts.schema, opts.name) },
      });
      if (!res.output_parsed) throw new AiError("Model không trả về JSON hợp lệ, hãy thử lại.", 502);
      return res.output_parsed as z.infer<T>;
    }

    const client = new Anthropic({ apiKey: cfg.apiKey });
    const isCurrentGen = /^claude-(opus-5-5|sonnet-5-5|opus-5|fable)/.test(cfg.model);
    const res = await client.beta.messages.parse({
      model: cfg.model,
      max_tokens: opts.maxTokens ?? 16000,
      system: opts.system,
      messages: [{ role: "user", content: opts.user }],
      output_config: { effort: "medium", format: betaZodOutputFormat(opts.schema) },
      ...(isCurrentGen ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    });
    if (res.stop_reason === "refusal") throw new AiError("Claude từ chối yêu cầu này.", 422);
    if (!res.parsed_output) throw new AiError("Claude không trả về JSON hợp lệ, hãy thử lại.", 502);
    return res.parsed_output as z.infer<T>;
  } catch (e) {
    throw toAiError(e, cfg.provider);
  }
}

function toAiError(e: unknown, provider: Provider): AiError {
  if (e instanceof AiError) return e;
  const label = PROVIDERS[provider].label;
  const status =
    e instanceof Anthropic.APIError || e instanceof OpenAI.APIError ? (e.status as number | undefined) : undefined;
  if (status === 401 || status === 403) return new AiError(`API key ${label} không hợp lệ hoặc không có quyền.`, 401);
  if (status === 404) return new AiError(`Không tìm thấy model trên ${label}. Kiểm tra lại tên model.`, 400);
  if (status === 429) return new AiError(`${label} báo vượt giới hạn hoặc hết credit (429).`, 429);
  if (status) return new AiError(`${label} lỗi ${status}.`, 502);
  if (e instanceof Anthropic.APIConnectionError || e instanceof OpenAI.APIConnectionError) {
    return new AiError(`Không kết nối được tới ${label}. Thử lại sau.`, 502);
  }
  return new AiError(e instanceof Error ? e.message : String(e), 500);
}

export function errorResponse(e: unknown): Response {
  const err = e instanceof AiError ? e : new AiError(e instanceof Error ? e.message : String(e));
  return Response.json({ error: err.message }, { status: err.status });
}
