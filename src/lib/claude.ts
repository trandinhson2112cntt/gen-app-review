import Anthropic from "@anthropic-ai/sdk";

export const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";

/**
 * Uses ANTHROPIC_API_KEY (or `ant auth login` profile) from the server env.
 * For local single-user use, a key can also be passed from the UI via the
 * `x-anthropic-key` header; it is used for that request only and never stored.
 */
export function clientFor(req: Request): Anthropic {
  const headerKey = req.headers.get("x-anthropic-key")?.trim();
  return headerKey ? new Anthropic({ apiKey: headerKey }) : new Anthropic();
}

export function errorResponse(e: unknown): Response {
  if (e instanceof Anthropic.AuthenticationError) {
    return Response.json(
      { error: "Thiếu hoặc sai Anthropic API key. Đặt ANTHROPIC_API_KEY trong .env.local hoặc nhập key ở mục Cài đặt." },
      { status: 401 },
    );
  }
  if (e instanceof Anthropic.RateLimitError) {
    return Response.json({ error: "Bị giới hạn tốc độ (429). Thử lại sau ít phút." }, { status: 429 });
  }
  if (e instanceof Anthropic.APIError) {
    return Response.json({ error: `Claude API lỗi ${e.status}: ${e.message}` }, { status: 502 });
  }
  const msg = e instanceof Error ? e.message : String(e);
  if (/api key|apiKey|authentication/i.test(msg)) {
    return Response.json(
      { error: "Chưa cấu hình Anthropic API key. Đặt ANTHROPIC_API_KEY trong .env.local hoặc nhập key ở mục Cài đặt." },
      { status: 401 },
    );
  }
  return Response.json({ error: msg }, { status: 500 });
}
