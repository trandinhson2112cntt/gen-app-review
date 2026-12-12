import { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type Anthropic from "@anthropic-ai/sdk";
import { AppProfileSchema } from "@/lib/profile";
import { LIMITS } from "@/lib/specs";
import { MODEL, clientFor, errorResponse } from "@/lib/claude";

export const maxDuration = 300;

const ListingSchema = z.object({
  apple: z.object({
    appName: z.string(),
    subtitle: z.string(),
    promotionalText: z.string(),
    description: z.string(),
    keywords: z.string(),
  }),
  google: z.object({
    title: z.string(),
    shortDescription: z.string(),
    fullDescription: z.string(),
  }),
  screenshotCaptions: z.array(z.object({ screenId: z.string(), headline: z.string(), subline: z.string() })),
  tips: z.array(z.string()),
});

export type Listing = z.infer<typeof ListingSchema>;

function violations(l: Listing): string[] {
  const v: string[] = [];
  const chk = (label: string, s: string, max: number) => {
    if (s.length > max) v.push(`${label} dài ${s.length} ký tự, giới hạn ${max}`);
  };
  chk("apple.appName", l.apple.appName, LIMITS.apple.appName);
  chk("apple.subtitle", l.apple.subtitle, LIMITS.apple.subtitle);
  chk("apple.promotionalText", l.apple.promotionalText, LIMITS.apple.promotionalText);
  chk("apple.description", l.apple.description, LIMITS.apple.description);
  chk("apple.keywords", l.apple.keywords, LIMITS.apple.keywords);
  chk("google.title", l.google.title, LIMITS.google.title);
  chk("google.shortDescription", l.google.shortDescription, LIMITS.google.shortDescription);
  chk("google.fullDescription", l.google.fullDescription, LIMITS.google.fullDescription);
  if (/,\s/.test(l.apple.keywords)) v.push("apple.keywords phải ngăn cách bằng dấu phẩy, không có khoảng trắng sau dấu phẩy");
  return v;
}

const SYSTEM = `You are an expert App Store Optimization (ASO) copywriter who helps first-time developers publish on the Apple App Store and Google Play.
Write store listing copy from the app profile the user provides. Follow these store rules strictly — character counts include spaces:
Apple App Store:
- appName: <= ${LIMITS.apple.appName} chars. Brand name, optionally "Name: Short Benefit".
- subtitle: <= ${LIMITS.apple.subtitle} chars. A benefit, do not repeat words already in appName.
- promotionalText: <= ${LIMITS.apple.promotionalText} chars.
- description: <= ${LIMITS.apple.description} chars, plain text (no markdown, no HTML), short paragraphs and "•" bullet lists, first 3 lines must hook the reader.
- keywords: <= ${LIMITS.apple.keywords} chars TOTAL, comma-separated with NO spaces after commas, singular forms, do not repeat words already in appName/subtitle, no competitor trademarks, no category name, no "app"/"free".
Google Play:
- title: <= ${LIMITS.google.title} chars.
- shortDescription: <= ${LIMITS.google.shortDescription} chars.
- fullDescription: <= ${LIMITS.google.fullDescription} chars, plain text, weave in the important keywords naturally (Google indexes this text) without keyword stuffing.
Both stores forbid: claims like "#1", "best", "top" without proof, prices/promotions in title, emoji in titles, mentioning other platforms, ALL CAPS shouting.
screenshotCaptions: one entry per screen in the profile (use the screen id), headline 2-5 words (<= 32 chars), subline <= 60 chars; in the listing language.
tips: 3-6 short, concrete tips for this specific app (e.g. what to emphasise in screenshot order, privacy label items from dataCollected, category choice). Write tips in Vietnamese.
Never invent features that are not in the profile.`;

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = AppProfileSchema.safeParse(body.profile);
    if (!parsed.success) {
      return Response.json({ error: "app-profile.json không hợp lệ: " + parsed.error.issues.map((i) => i.path.join(".") + " " + i.message).join("; ") }, { status: 400 });
    }
    const language: string = typeof body.language === "string" && body.language ? body.language : parsed.data.app.defaultLocale;
    const client = clientFor(req);

    const messages: Anthropic.Beta.BetaMessageParam[] = [
      {
        role: "user",
        content: `Listing language: ${language}\n\nApp profile JSON:\n${JSON.stringify(parsed.data, null, 2)}`,
      },
    ];

    let result: Listing | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await client.beta.messages.parse({
        model: MODEL,
        max_tokens: 16000,
        system: SYSTEM,
        messages,
        output_config: { effort: "medium", format: betaZodOutputFormat(ListingSchema) },
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      });
      if (res.stop_reason === "refusal") {
        return Response.json({ error: "Claude từ chối yêu cầu này." }, { status: 422 });
      }
      if (!res.parsed_output) {
        return Response.json({ error: "Claude không trả về JSON hợp lệ, hãy thử lại." }, { status: 502 });
      }
      result = res.parsed_output;
      const v = violations(result);
      if (v.length === 0) break;
      messages.push({ role: "assistant", content: res.content });
      messages.push({
        role: "user",
        content: `Some fields break the store limits:\n- ${v.join("\n- ")}\nReturn the full corrected JSON. Shorten only what is needed.`,
      });
    }
    return Response.json({ listing: result, violations: result ? violations(result) : [], model: MODEL });
  } catch (e) {
    return errorResponse(e);
  }
}
