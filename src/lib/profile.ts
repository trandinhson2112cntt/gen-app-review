import { z } from "zod";

const hex = z.string().regex(/^#([0-9a-fA-F]{6})$/, "Màu phải dạng #RRGGBB");

export const AppProfileSchema = z.object({
  schemaVersion: z.literal("1.0"),
  app: z.object({
    name: z.string().min(1),
    tagline: z.string().default(""),
    oneLiner: z.string().default(""),
    platforms: z.array(z.enum(["ios", "android"])).min(1),
    supportsTablet: z.boolean().default(false),
    category: z
      .object({ ios: z.string().default(""), android: z.string().default("") })
      .default({ ios: "", android: "" }),
    defaultLocale: z.string().default("en-US"),
    monetization: z.enum(["free", "freemium", "paid", "subscription", "ads"]).default("free"),
    website: z.string().default(""),
    supportEmail: z.string().default(""),
    privacyPolicyUrl: z.string().default(""),
  }),
  audience: z
    .object({
      primary: z.string().default(""),
      painPoints: z.array(z.string()).default([]),
      tone: z.string().default("friendly"),
    })
    .default({ primary: "", painPoints: [], tone: "friendly" }),
  brand: z.object({
    primaryColor: hex,
    secondaryColor: hex,
    accentColor: hex.optional(),
    backgroundColor: hex.optional(),
    textOnPrimary: hex.default("#FFFFFF"),
    style: z.string().default(""),
    logoDescription: z.string().default(""),
  }),
  features: z
    .array(
      z.object({
        title: z.string(),
        description: z.string().default(""),
        benefit: z.string().default(""),
      }),
    )
    .min(1),
  screens: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        purpose: z.string().default(""),
        relatedFeature: z.string().default(""),
        suggestedCaption: z.string().default(""),
      }),
    )
    .default([]),
  keywords: z.array(z.string()).default([]),
  competitors: z.array(z.string()).default([]),
  dataCollected: z.array(z.string()).default([]),
});

export type AppProfile = z.infer<typeof AppProfileSchema>;

export const SAMPLE_PROFILE: AppProfile = {
  schemaVersion: "1.0",
  app: {
    name: "FitStreak",
    tagline: "Build workouts that stick",
    oneLiner: "A habit-based home workout tracker with 10-minute routines and streaks.",
    platforms: ["ios", "android"],
    supportsTablet: true,
    category: { ios: "Health & Fitness", android: "Health & Fitness" },
    defaultLocale: "en-US",
    monetization: "freemium",
    website: "https://example.com",
    supportEmail: "support@example.com",
    privacyPolicyUrl: "https://example.com/privacy",
  },
  audience: {
    primary: "Busy adults 25-40 who want to work out at home without equipment",
    painPoints: ["No time for the gym", "Lose motivation after a week"],
    tone: "energetic, encouraging",
  },
  brand: {
    primaryColor: "#FF5A36",
    secondaryColor: "#7B2FF7",
    accentColor: "#FFD166",
    backgroundColor: "#0F0F1A",
    textOnPrimary: "#FFFFFF",
    style: "bold, rounded, playful",
    logoDescription: "A flame shaped like a checkmark",
  },
  features: [
    { title: "10-minute routines", description: "Guided workouts with no equipment", benefit: "Fit exercise into any schedule" },
    { title: "Streak tracking", description: "Daily streaks and reminders", benefit: "Stay motivated every day" },
    { title: "Progress charts", description: "Weekly stats and body metrics", benefit: "See your results" },
  ],
  screens: [
    { id: "home", name: "Home", purpose: "Today's workout and streak", relatedFeature: "Streak tracking", suggestedCaption: "Never break your streak" },
    { id: "workout", name: "Workout player", purpose: "Guided exercise with timer", relatedFeature: "10-minute routines", suggestedCaption: "Just 10 minutes a day" },
    { id: "stats", name: "Progress", purpose: "Charts of weekly activity", relatedFeature: "Progress charts", suggestedCaption: "Watch your progress grow" },
  ],
  keywords: ["home workout", "fitness tracker", "habit", "streak"],
  competitors: [],
  dataCollected: ["email", "fitness data"],
};

export const PROMPT_TEMPLATE = `You are helping me prepare my mobile app for release on the Apple App Store and Google Play.
Analyze THIS codebase (read the README, app config such as app.json / Info.plist / AndroidManifest.xml / pubspec.yaml / package.json, theme/color files, navigation/routes, and the main screens) and output ONE JSON object that follows the schema below exactly.

Rules:
- Output ONLY the JSON, no markdown fences, no commentary.
- Write all text in English unless I say otherwise.
- Colors must be #RRGGBB hex taken from the real theme/brand files (primary = main brand color, secondary = second most prominent). If none exist, propose a harmonious pair.
- "features": 3-6 user-facing features, phrased as benefits a user cares about, not technical details.
- "screens": the 3-8 most important screens a new user would see, in the order I should show them in store screenshots. "id" must be short kebab-case. "suggestedCaption" is a punchy 2-5 word marketing headline for that screen.
- "category": use the official store category names (Apple: e.g. "Health & Fitness", "Productivity"; Google Play: e.g. "Health & Fitness", "Productivity").
- "supportsTablet": true only if the project has iPad / tablet layouts or does not restrict to phone.
- "dataCollected": list personal data the app collects (from analytics SDKs, auth, forms) — this helps with privacy labels.
- If you cannot find something, make a sensible best guess and keep the field (empty string or empty array is acceptable).

Schema (TypeScript notation):
{
  "schemaVersion": "1.0",
  "app": {
    "name": string,                 // display name, <= 30 chars ideally
    "tagline": string,              // short marketing line, <= 30 chars
    "oneLiner": string,             // one sentence: what the app does and for whom
    "platforms": ("ios" | "android")[],
    "supportsTablet": boolean,
    "category": { "ios": string, "android": string },
    "defaultLocale": string,        // e.g. "en-US"
    "monetization": "free" | "freemium" | "paid" | "subscription" | "ads",
    "website": string,
    "supportEmail": string,
    "privacyPolicyUrl": string
  },
  "audience": { "primary": string, "painPoints": string[], "tone": string },
  "brand": {
    "primaryColor": "#RRGGBB",
    "secondaryColor": "#RRGGBB",
    "accentColor": "#RRGGBB",
    "backgroundColor": "#RRGGBB",
    "textOnPrimary": "#RRGGBB",
    "style": string,                // e.g. "minimal, rounded, calm"
    "logoDescription": string       // describe the existing logo/icon, or an idea if none
  },
  "features": [ { "title": string, "description": string, "benefit": string } ],
  "screens": [ { "id": string, "name": string, "purpose": string, "relatedFeature": string, "suggestedCaption": string } ],
  "keywords": string[],             // 5-15 search terms users might type
  "competitors": string[],
  "dataCollected": string[]
}

Save the result as app-profile.json in the project root.`;
