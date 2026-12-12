"use client";

import { useEffect, useState } from "react";
import { PROVIDERS, type Provider } from "@/lib/ai-providers";

export interface AiSettingsValue {
  provider: Provider;
  keys: Record<Provider, string>;
  models: Record<Provider, string>;
  remember: boolean;
}

const STORAGE = "store-asset-studio.ai";

export const DEFAULT_AI: AiSettingsValue = {
  provider: "anthropic",
  keys: { anthropic: "", openai: "" },
  models: { anthropic: PROVIDERS.anthropic.defaultModel, openai: PROVIDERS.openai.defaultModel },
  remember: true,
};

/** Request headers for the API routes. The key goes to our own server for this request only. */
export function aiHeaders(v: AiSettingsValue): Record<string, string> {
  const h: Record<string, string> = { "content-type": "application/json", "x-ai-provider": v.provider, "x-ai-model": v.models[v.provider] };
  const k = v.keys[v.provider].trim();
  if (k) h["x-ai-key"] = k;
  return h;
}

export function useAiSettings() {
  const [value, setValue] = useState<AiSettingsValue>(DEFAULT_AI);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (raw) setValue({ ...DEFAULT_AI, ...JSON.parse(raw) });
    } catch {
      /* ignore corrupt storage */
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    if (value.remember) localStorage.setItem(STORAGE, JSON.stringify(value));
    else localStorage.removeItem(STORAGE);
  }, [value, loaded]);

  return [value, setValue] as const;
}

export function AiSettings({ value, onChange }: { value: AiSettingsValue; onChange: (v: AiSettingsValue) => void }) {
  const p = PROVIDERS[value.provider];
  const key = value.keys[value.provider];
  const [show, setShow] = useState(false);
  const looksWrong = key && !key.startsWith(p.keyPrefix);
  const hasKey = !!key.trim();

  return (
    <details className="rounded-xl border border-zinc-200 bg-white p-4 text-sm dark:border-zinc-800 dark:bg-zinc-900" open={!hasKey}>
      <summary className="cursor-pointer font-medium">
        AI của bạn: {p.label} · {value.models[value.provider]} {hasKey ? "· đã có key ✓" : "· chưa nhập key"}
      </summary>
      <div className="mt-3 grid gap-3 md:grid-cols-[200px_1fr_220px]">
        <label className="block">
          Nhà cung cấp
          <select
            className="input mt-1"
            value={value.provider}
            onChange={(e) => onChange({ ...value, provider: e.target.value as Provider })}
          >
            {(Object.keys(PROVIDERS) as Provider[]).map((id) => (
              <option key={id} value={id}>
                {PROVIDERS[id].label}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          API key ({" "}
          <a href={p.keyUrl} target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline">
            lấy key ở đây
          </a>
          )
          <div className="mt-1 flex gap-2">
            <input
              type={show ? "text" : "password"}
              autoComplete="off"
              spellCheck={false}
              className="input font-mono"
              placeholder={`${p.keyPrefix}…`}
              value={key}
              onChange={(e) => onChange({ ...value, keys: { ...value.keys, [value.provider]: e.target.value } })}
            />
            <button type="button" className="rounded-lg border px-2 text-xs" onClick={() => setShow(!show)}>
              {show ? "Ẩn" : "Hiện"}
            </button>
            <button
              type="button"
              className="rounded-lg border px-2 text-xs text-red-600"
              onClick={() => onChange({ ...value, keys: { ...value.keys, [value.provider]: "" } })}
            >
              Xoá
            </button>
          </div>
          {looksWrong && <span className="text-xs text-amber-600">Key của {p.label} thường bắt đầu bằng “{p.keyPrefix}”.</span>}
        </label>
        <label className="block">
          Model
          <input
            className="input mt-1 font-mono"
            list={`models-${value.provider}`}
            value={value.models[value.provider]}
            onChange={(e) => onChange({ ...value, models: { ...value.models, [value.provider]: e.target.value } })}
          />
          <datalist id={`models-${value.provider}`}>
            {p.models.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </label>
      </div>
      <label className="mt-3 flex items-center gap-2">
        <input type="checkbox" checked={value.remember} onChange={(e) => onChange({ ...value, remember: e.target.checked })} />
        Nhớ key trên trình duyệt này (localStorage)
      </label>
      <p className="mt-2 text-xs text-zinc-500">
        Key chỉ nằm trong trình duyệt của bạn và được gửi kèm từng yêu cầu AI tới server của app để gọi {p.label}; server không lưu
        hay ghi log key. Chi phí tính vào tài khoản của bạn. Phần screenshot và icon không cần key.
        Lưu ý: gói Cursor / ChatGPT / Claude.ai trả phí theo tháng không cung cấp API key — cần key API riêng từ trang nhà cung cấp.
      </p>
    </details>
  );
}
