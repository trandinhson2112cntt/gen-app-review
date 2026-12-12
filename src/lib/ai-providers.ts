// Shared between client and server: which AI providers users can bring a key for.
export type Provider = "anthropic" | "openai";

export const PROVIDERS: Record<
  Provider,
  { label: string; defaultModel: string; models: string[]; keyPrefix: string; keyUrl: string }
> = {
  anthropic: {
    label: "Claude (Anthropic)",
    defaultModel: "claude-opus-5-5",
    models: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"],
    keyPrefix: "sk-ant-",
    keyUrl: "https://console.anthropic.com/settings/keys",
  },
  openai: {
    label: "OpenAI (GPT / Codex)",
    defaultModel: "gpt-6.2-astra",
    models: ["gpt-6.2-astra", "gpt-5.4-mini"],
    keyPrefix: "sk-",
    keyUrl: "https://platform.openai.com/api-keys",
  },
};
