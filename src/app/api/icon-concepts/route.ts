import { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { AppProfileSchema } from "@/lib/profile";
import { MODEL, clientFor, errorResponse } from "@/lib/claude";

export const maxDuration = 300;

const ConceptsSchema = z.object({
  concepts: z.array(
    z.object({
      name: z.string(),
      rationale: z.string(),
      backgroundFrom: z.string(),
      backgroundTo: z.string(),
      foregroundSvg: z.string(),
    }),
  ),
});

const SYSTEM = `You are a senior app icon designer. Design simple, bold, recognisable app icon artwork that reads well at 48px.
Return 3 distinct concepts. For each:
- backgroundFrom / backgroundTo: #RRGGBB colors for a square background (use the same value twice for a flat color). Base them on the brand colors.
- foregroundSvg: a complete standalone SVG string with xmlns="http://www.w3.org/2000/svg", width="1024" height="1024" viewBox="0 0 1024 1024", TRANSPARENT background (no full-canvas rect), artwork centered and contained within the central 640x640 area.
  Use only basic shapes and paths (path, circle, rect, polygon, ellipse, g, linearGradient). NO text elements, NO letters unless drawn as paths, NO images, NO scripts, NO external references, NO filters.
  Flat design, 1-3 colors that contrast strongly with the background. No drop shadows, no rounded-square plate (the stores apply masks).
- rationale: one sentence in Vietnamese.`;

function sanitize(svg: string): string | null {
  const s = svg.trim();
  if (!s.startsWith("<svg") || !s.endsWith("</svg>")) return null;
  if (/<script|on\w+\s*=|<image|<foreignObject|href\s*=\s*["'](?!#)/i.test(s)) return null;
  return s;
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = AppProfileSchema.safeParse(body.profile);
    if (!parsed.success) return Response.json({ error: "app-profile.json không hợp lệ" }, { status: 400 });
    const p = parsed.data;
    const client = clientFor(req);
    const res = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 32000,
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `App: ${p.app.name} — ${p.app.oneLiner}
Category: ${p.app.category.ios || p.app.category.android}
Brand colors: primary ${p.brand.primaryColor}, secondary ${p.brand.secondaryColor}${p.brand.accentColor ? ", accent " + p.brand.accentColor : ""}
Style: ${p.brand.style}
Logo idea: ${p.brand.logoDescription}
Key features: ${p.features.map((f) => f.title).join(", ")}`,
        },
      ],
      output_config: { effort: "medium", format: betaZodOutputFormat(ConceptsSchema) },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
    if (res.stop_reason === "refusal") return Response.json({ error: "Claude từ chối yêu cầu này." }, { status: 422 });
    if (!res.parsed_output) return Response.json({ error: "Claude không trả về JSON hợp lệ, hãy thử lại." }, { status: 502 });
    const concepts = res.parsed_output.concepts
      .map((c) => ({ ...c, foregroundSvg: sanitize(c.foregroundSvg) }))
      .filter((c): c is typeof c & { foregroundSvg: string } => !!c.foregroundSvg);
    return Response.json({ concepts });
  } catch (e) {
    return errorResponse(e);
  }
}
