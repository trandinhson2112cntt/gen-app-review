"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import JSZip from "jszip";
import { AppProfileSchema, PROMPT_TEMPLATE, SAMPLE_PROFILE, type AppProfile } from "@/lib/profile";
import { LIMITS, SCREENSHOT_TARGETS, type ScreenshotTarget } from "@/lib/specs";
import { canvasToJpeg, fileToDataUrl, loadImage, svgToDataUrl } from "@/lib/encode";
import { renderScreenshot, isTabletShot, LAYOUTS, type ShotStyle } from "@/lib/render";
import { buildIconSet, type IconBuildResult, type IconStyle } from "@/lib/icon";
import type { Listing } from "@/app/api/listing/route";

interface Shot {
  id: string;
  name: string;
  img: HTMLImageElement;
  headline: string;
  subline: string;
}

const MAX_SHOTS = 5;

interface Concept {
  name: string;
  rationale: string;
  backgroundFrom: string;
  backgroundTo: string;
  foregroundSvg: string;
}

const LANGS = [
  ["en-US", "English (US)"],
  ["vi", "Tiếng Việt"],
  ["ja", "日本語"],
  ["ko", "한국어"],
  ["zh-Hans", "简体中文"],
  ["es-ES", "Español"],
  ["fr-FR", "Français"],
  ["de-DE", "Deutsch"],
  ["pt-BR", "Português (BR)"],
] as const;

function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "app";
}

function Section({ n, title, children, desc }: { n: number; title: string; desc?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="flex items-center gap-3 text-lg font-semibold">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-600 text-sm text-white">{n}</span>
        {title}
      </h2>
      {desc && <p className="mt-1 text-sm text-zinc-500">{desc}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Btn(props: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" }) {
  const { variant = "primary", className = "", ...rest } = props;
  const base = "rounded-lg px-4 py-2 text-sm font-medium transition disabled:opacity-50 disabled:cursor-not-allowed";
  const v =
    variant === "primary"
      ? "bg-indigo-600 text-white hover:bg-indigo-500"
      : "border border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800";
  return <button {...rest} className={`${base} ${v} ${className}`} />;
}

function Counter({ value, max }: { value: string; max: number }) {
  const over = value.length > max;
  return (
    <span className={`text-xs tabular-nums ${over ? "font-semibold text-red-600" : "text-zinc-500"}`}>
      {value.length}/{max}
    </span>
  );
}

function Field({ label, value, max, onChange, rows = 1 }: { label: string; value: string; max: number; rows?: number; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <div className="mb-1 flex items-center justify-between text-sm font-medium">
        <span>{label}</span>
        <span className="flex items-center gap-2">
          <Counter value={value} max={max} />
          <button type="button" className="text-xs text-indigo-600 hover:underline" onClick={() => navigator.clipboard.writeText(value)}>
            Copy
          </button>
        </span>
      </div>
      {rows > 1 ? (
        <textarea className="input" rows={rows} value={value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input className="input" value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  );
}

export default function Studio() {
  const [apiKey, setApiKey] = useState("");
  const [profile, setProfile] = useState<AppProfile | null>(null);
  const [profileText, setProfileText] = useState("");
  const [profileErr, setProfileErr] = useState<string | null>(null);
  const [shots, setShots] = useState<Shot[]>([]);
  const [style, setStyle] = useState<ShotStyle>({
    layout: "caption-top",
    bgFrom: "#4F46E5",
    bgTo: "#9333EA",
    textColor: "#FFFFFF",
    frameColor: "#111111",
    showFrame: true,
  });
  const [targets, setTargets] = useState<Record<string, boolean>>(
    Object.fromEntries(SCREENSHOT_TARGETS.map((t) => [t.id, true])),
  );
  const [previewTarget, setPreviewTarget] = useState<string>("ios-6.9");
  const [previews, setPreviews] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});

  // icon
  const [logo, setLogo] = useState<HTMLImageElement | null>(null);
  const [iconStyle, setIconStyle] = useState<IconStyle>({
    bgType: "gradient",
    bgFrom: "#4F46E5",
    bgTo: "#9333EA",
    logoScale: 0.6,
    monogram: "A",
    monogramColor: "#FFFFFF",
  });
  const [iconResult, setIconResult] = useState<IconBuildResult | null>(null);
  const [concepts, setConcepts] = useState<Concept[]>([]);
  const [conceptErr, setConceptErr] = useState<string | null>(null);

  // listing
  const [lang, setLang] = useState("en-US");
  const [listing, setListing] = useState<Listing | null>(null);
  const [listingErr, setListingErr] = useState<string | null>(null);

  const headers = useMemo(() => {
    const h: Record<string, string> = { "content-type": "application/json" };
    if (apiKey.trim()) h["x-anthropic-key"] = apiKey.trim();
    return h;
  }, [apiKey]);

  const applyProfile = useCallback((p: AppProfile) => {
    setProfile(p);
    setProfileErr(null);
    setStyle((s) => ({ ...s, bgFrom: p.brand.primaryColor, bgTo: p.brand.secondaryColor, textColor: p.brand.textOnPrimary }));
    setIconStyle((s) => ({
      ...s,
      bgFrom: p.brand.primaryColor,
      bgTo: p.brand.secondaryColor,
      monogram: p.app.name.trim().charAt(0).toUpperCase(),
      monogramColor: p.brand.textOnPrimary,
    }));
    setTargets(
      Object.fromEntries(
        SCREENSHOT_TARGETS.map((t) => {
          const platformOk = t.store === "apple" ? p.app.platforms.includes("ios") : p.app.platforms.includes("android");
          const tabletOk = t.device === "ipad" || t.device === "android-tablet" ? p.app.supportsTablet : true;
          return [t.id, platformOk && tabletOk];
        }),
      ),
    );
    setLang(p.app.defaultLocale || "en-US");
    setShots((prev) => prev.map((s, i) => ({ ...s, ...captionFor(p, i) })));
  }, []);

  function parseProfile(text: string) {
    setProfileText(text);
    try {
      const raw = JSON.parse(text.replace(/^```(json)?|```$/gm, "").trim());
      const r = AppProfileSchema.safeParse(raw);
      if (!r.success) {
        setProfileErr(r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n"));
        return;
      }
      applyProfile(r.data);
    } catch (e) {
      setProfileErr("JSON không hợp lệ: " + (e as Error).message);
    }
  }

  function captionFor(p: AppProfile | null, i: number) {
    if (!p) return {};
    const sc = p.screens[i];
    const feat = p.features.find((f) => f.title === sc?.relatedFeature) || p.features[i];
    return {
      headline: sc?.suggestedCaption || feat?.title || "",
      subline: feat?.benefit || feat?.description || "",
    };
  }

  async function addShots(files: FileList | null) {
    if (!files) return;
    const room = MAX_SHOTS - shots.length;
    const all = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (room <= 0) {
      setUploadMsg(`Tối đa ${MAX_SHOTS} ảnh. Xoá bớt ảnh để thêm ảnh mới.`);
      return;
    }
    const list = all.slice(0, room);
    setUploadMsg(all.length > room ? `Chỉ nhận ${MAX_SHOTS} ảnh — đã bỏ qua ${all.length - room} ảnh.` : null);
    const loaded: Shot[] = [];
    for (const f of list) {
      const img = await loadImage(await fileToDataUrl(f));
      loaded.push({ id: crypto.randomUUID(), name: f.name, img, headline: "", subline: "" });
    }
    setShots((prev) => {
      const merged = [...prev, ...loaded].slice(0, MAX_SHOTS);
      return merged.map((s, i) => (s.headline || s.subline ? s : { ...s, ...captionFor(profile, i) }));
    });
  }

  function move(i: number, d: number) {
    setShots((prev) => {
      const a = [...prev];
      const j = i + d;
      if (j < 0 || j >= a.length) return a;
      [a[i], a[j]] = [a[j], a[i]];
      return a;
    });
  }

  /** Phone targets get phone screenshots; tablet targets get tablet screenshots when any exist, else phone ones. */
  function shotsFor(t: ScreenshotTarget): Shot[] {
    const tablet = shots.filter((s) => isTabletShot(s.img));
    const phone = shots.filter((s) => !isTabletShot(s.img));
    if (t.device === "ipad" || t.device === "android-tablet") return tablet.length ? tablet : phone;
    return phone.length ? phone : shots;
  }

  // live preview at 1/4 scale
  useEffect(() => {
    const t = SCREENSHOT_TARGETS.find((x) => x.id === previewTarget)!;
    const small: ScreenshotTarget = { ...t, width: Math.round(t.width / 4), height: Math.round(t.height / 4) };
    const id = setTimeout(() => {
      const list = shotsFor(t);
      setPreviews(
        list.map((s, i) =>
          renderScreenshot(small, s, style, { index: i, total: list.length, next: list[(i + 1) % list.length] }).toDataURL("image/jpeg", 0.85),
        ),
      );
    }, 150);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shots, style, previewTarget]);

  // template gallery thumbnails (first two shots, iPhone 6.9" at 1/8 scale)
  useEffect(() => {
    const id = setTimeout(() => {
      const t = SCREENSHOT_TARGETS[0];
      const tiny: ScreenshotTarget = { ...t, width: Math.round(t.width / 8), height: Math.round(t.height / 8) };
      const list = shots.filter((s) => !isTabletShot(s.img));
      const first = list[0] || shots[0];
      if (!first) return setThumbs({});
      const out: Record<string, string> = {};
      for (const l of LAYOUTS) {
        out[l.id] = renderScreenshot(tiny, first, { ...style, layout: l.id }, { index: 0, total: Math.max(1, list.length), next: list[1] || first }).toDataURL(
          "image/jpeg",
          0.8,
        );
      }
      setThumbs(out);
    }, 250);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shots, style.bgFrom, style.bgTo, style.textColor, style.frameColor, style.showFrame]);

  async function buildScreenshots(zip: JSZip) {
    const sel = SCREENSHOT_TARGETS.filter((t) => targets[t.id]);
    for (const t of sel) {
      const list = shotsFor(t).slice(0, t.store === "apple" ? LIMITS.apple.screenshotsPerSize : LIMITS.google.screenshotsPerType);
      for (let i = 0; i < list.length; i++) {
        setBusy(`Đang render ${t.label} (${i + 1}/${list.length})…`);
        await new Promise((r) => setTimeout(r, 0));
        const c = renderScreenshot(t, list[i], style, { index: i, total: list.length, next: list[(i + 1) % list.length] });
        zip.file(`screenshots/${t.folder}/${String(i + 1).padStart(2, "0")}.jpg`, await canvasToJpeg(c));
      }
    }
  }

  async function downloadScreenshots() {
    if (!shots.length) return;
    const zip = new JSZip();
    await buildScreenshots(zip);
    setBusy("Đang nén ZIP…");
    download(await zip.generateAsync({ type: "blob" }), `${slug(profile?.app.name || "app")}-screenshots.zip`);
    setBusy(null);
  }

  // icons
  const rebuildIcons = useCallback(async () => {
    const r = await buildIconSet(logo, iconStyle, {
      name: profile?.app.name || "My App",
      tagline: profile?.app.tagline || "",
      textColor: profile?.brand.textOnPrimary || "#FFFFFF",
    });
    setIconResult(r);
    return r;
  }, [logo, iconStyle, profile]);

  useEffect(() => {
    const id = setTimeout(() => void rebuildIcons(), 200);
    return () => clearTimeout(id);
  }, [rebuildIcons]);

  async function downloadIcons() {
    const r = await rebuildIcons();
    const zip = new JSZip();
    for (const [p, data] of Object.entries(r.files)) zip.file(p, data);
    download(await zip.generateAsync({ type: "blob" }), `${slug(profile?.app.name || "app")}-icons.zip`);
  }

  async function genConcepts() {
    if (!profile) return;
    setBusy("Claude đang thiết kế icon…");
    setConceptErr(null);
    try {
      const res = await fetch("/api/icon-concepts", { method: "POST", headers, body: JSON.stringify({ profile }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      setConcepts(j.concepts);
    } catch (e) {
      setConceptErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function pickConcept(c: Concept) {
    setLogo(await loadImage(svgToDataUrl(c.foregroundSvg)));
    const hex = /^#[0-9a-fA-F]{6}$/;
    setIconStyle((s) => ({
      ...s,
      bgType: c.backgroundFrom === c.backgroundTo ? "solid" : "gradient",
      bgFrom: hex.test(c.backgroundFrom) ? c.backgroundFrom : s.bgFrom,
      bgTo: hex.test(c.backgroundTo) ? c.backgroundTo : s.bgTo,
      logoScale: 0.9,
    }));
  }

  // listing
  async function genListing() {
    if (!profile) return;
    setBusy("Claude đang viết nội dung listing…");
    setListingErr(null);
    try {
      const res = await fetch("/api/listing", { method: "POST", headers, body: JSON.stringify({ profile, language: lang }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      setListing(j.listing);
    } catch (e) {
      setListingErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  function applyCaptions() {
    if (!listing || !profile) return;
    setShots((prev) =>
      prev.map((s, i) => {
        const screenId = profile.screens[i]?.id;
        const c = listing.screenshotCaptions.find((x) => x.screenId === screenId) || listing.screenshotCaptions[i];
        return c ? { ...s, headline: c.headline, subline: c.subline } : s;
      }),
    );
  }

  function listingText(l: Listing) {
    return `=== APPLE APP STORE ===
App Name (${l.apple.appName.length}/${LIMITS.apple.appName}):
${l.apple.appName}

Subtitle (${l.apple.subtitle.length}/${LIMITS.apple.subtitle}):
${l.apple.subtitle}

Promotional Text (${l.apple.promotionalText.length}/${LIMITS.apple.promotionalText}):
${l.apple.promotionalText}

Keywords (${l.apple.keywords.length}/${LIMITS.apple.keywords}):
${l.apple.keywords}

Description (${l.apple.description.length}/${LIMITS.apple.description}):
${l.apple.description}

=== GOOGLE PLAY ===
Title (${l.google.title.length}/${LIMITS.google.title}):
${l.google.title}

Short description (${l.google.shortDescription.length}/${LIMITS.google.shortDescription}):
${l.google.shortDescription}

Full description (${l.google.fullDescription.length}/${LIMITS.google.fullDescription}):
${l.google.fullDescription}
`;
  }

  async function downloadAll() {
    const zip = new JSZip();
    if (shots.length) await buildScreenshots(zip);
    setBusy("Đang tạo icon…");
    const r = await rebuildIcons();
    for (const [p, data] of Object.entries(r.files)) zip.file(p, data);
    if (listing) {
      zip.file("listing/listing.json", JSON.stringify(listing, null, 2));
      zip.file("listing/listing.txt", listingText(listing));
    }
    if (profile) zip.file("app-profile.json", JSON.stringify(profile, null, 2));
    zip.file("README.txt", readme());
    setBusy("Đang nén ZIP…");
    download(await zip.generateAsync({ type: "blob" }), `${slug(profile?.app.name || "app")}-store-kit.zip`);
    setBusy(null);
  }

  function readme() {
    return `STORE KIT — hướng dẫn upload

screenshots/apple/*     → App Store Connect > App > (phiên bản) > Previews and Screenshots. Kéo thả theo đúng nhóm kích thước.
screenshots/google-play → Play Console > Grow > Store presence > Main store listing > Phone / 7-inch / 10-inch tablet screenshots.
icons/apple/AppIcon.appiconset → thay thư mục Assets.xcassets/AppIcon.appiconset trong Xcode (icon store lấy từ bản build).
icons/google-play/play-store-icon-512.png → Play Console > App icon.
icons/google-play/feature-graphic-1024x500.jpg → Play Console > Feature graphic.
icons/android/res/*     → copy vào android/app/src/main/res/ (ghi đè mipmap-*). Đã có adaptive icon + monochrome.
listing/listing.txt     → copy từng trường vào App Store Connect / Play Console.

Checklist trước khi submit:
[ ] Apple: ít nhất 1 bộ screenshot iPhone (6.9" hoặc 6.5"), iPad 13" nếu app hỗ trợ iPad.
[ ] Google: ≥2 screenshot phone; ≥4 screenshot cho tablet nếu hỗ trợ tablet.
[ ] Privacy Policy URL, Support URL (Apple), Data safety form (Google), App Privacy labels (Apple).
[ ] Screenshot phải phản ánh đúng UI thật của app (Apple 2.3.3 / Google metadata policy).
`;
  }

  const groups = (["apple", "google"] as const).map((store) => ({
    store,
    items: SCREENSHOT_TARGETS.filter((t) => t.store === store),
  }));

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold">Store Asset Studio</h1>
        <p className="text-zinc-600 dark:text-zinc-400">
          Chuẩn bị trọn bộ screenshot, icon và nội dung listing cho App Store & Google Play — đúng kích thước, đúng giới hạn ký tự.
        </p>
        <details className="text-sm">
          <summary className="cursor-pointer text-zinc-500">Cài đặt Claude API key (nếu server chưa có ANTHROPIC_API_KEY)</summary>
          <input
            type="password"
            className="input mt-2 max-w-md"
            placeholder="sk-ant-…"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
          />
          <p className="mt-1 text-xs text-zinc-500">Key chỉ gửi kèm request tới server của bạn, không lưu lại.</p>
        </details>
      </header>

      {busy && (
        <div className="sticky top-2 z-10 rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white shadow">{busy}</div>
      )}

      <Section n={1} title="Tạo app-profile.json bằng coding agent" desc="Chạy prompt này trong Claude Code / Cursor / Copilot ngay tại thư mục project app của bạn. Agent sẽ đọc code và xuất file app-profile.json.">
        <pre className="max-h-64 overflow-auto rounded-lg bg-zinc-950 p-4 text-xs text-zinc-100">{PROMPT_TEMPLATE}</pre>
        <div className="mt-3 flex flex-wrap gap-2">
          <Btn onClick={() => navigator.clipboard.writeText(PROMPT_TEMPLATE)}>Copy prompt</Btn>
          <Btn variant="ghost" onClick={() => download(new Blob([PROMPT_TEMPLATE], { type: "text/markdown" }), "store-profile-prompt.md")}>
            Tải prompt (.md)
          </Btn>
          <Btn variant="ghost" onClick={() => download(new Blob([JSON.stringify(SAMPLE_PROFILE, null, 2)], { type: "application/json" }), "app-profile.sample.json")}>
            Tải file mẫu
          </Btn>
        </div>
      </Section>

      <Section n={2} title="Upload app-profile.json & screenshots thật">
        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <label className="cursor-pointer rounded-lg border border-dashed border-zinc-400 px-4 py-2 text-sm hover:bg-zinc-50 dark:hover:bg-zinc-800">
                Chọn app-profile.json
                <input
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) parseProfile(await f.text());
                  }}
                />
              </label>
              <Btn variant="ghost" onClick={() => parseProfile(JSON.stringify(SAMPLE_PROFILE, null, 2))}>
                Dùng dữ liệu mẫu
              </Btn>
            </div>
            <textarea
              className="input font-mono text-xs"
              rows={10}
              placeholder="…hoặc dán JSON vào đây"
              value={profileText}
              onChange={(e) => parseProfile(e.target.value)}
            />
            {profileErr && <pre className="whitespace-pre-wrap rounded bg-red-50 p-2 text-xs text-red-700">{profileErr}</pre>}
            {profile && !profileErr && (
              <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
                ✓ <b>{profile.app.name}</b> — {profile.features.length} tính năng, {profile.screens.length} màn hình, nền tảng:{" "}
                {profile.app.platforms.join(", ")}
                {profile.app.supportsTablet ? " + tablet" : ""}
              </div>
            )}
          </div>
          <div className="space-y-2">
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-zinc-300 p-6 text-sm text-zinc-500 hover:bg-zinc-50 dark:hover:bg-zinc-800">
              <span className="font-medium text-zinc-700 dark:text-zinc-300">Thêm screenshot (PNG/JPG, tối đa {MAX_SHOTS} ảnh)</span>
              <span>Chụp từ simulator/máy thật, theo thứ tự màn hình trong profile. Ảnh iPad/tablet (tự nhận theo tỉ lệ) chỉ dùng cho slot tablet; nếu không có, slot tablet dùng ảnh điện thoại.</span>
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                disabled={shots.length >= MAX_SHOTS}
                onChange={(e) => {
                  void addShots(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
            <p className="text-xs text-zinc-500">
              Đã có {shots.length}/{MAX_SHOTS} ảnh (Google cần tối thiểu 2; 4–5 ảnh là lý tưởng).
            </p>
            {uploadMsg && <p className="text-xs text-amber-600">{uploadMsg}</p>}
          </div>
        </div>

        {shots.length > 0 && (
          <div className="mt-6 space-y-3">
            {shots.map((s, i) => (
              <div key={s.id} className="flex items-start gap-4 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={s.img.src} alt={s.name} className="h-24 w-auto rounded border" />
                <div className="flex-1 space-y-2">
                  <div className="text-xs text-zinc-500">
                    #{i + 1} · {s.name} · {s.img.naturalWidth}×{s.img.naturalHeight} · {isTabletShot(s.img) ? "tablet" : "phone"}
                  </div>
                  <input
                    className="input"
                    placeholder="Headline (2–5 từ)"
                    value={s.headline}
                    onChange={(e) => setShots((p) => p.map((x) => (x.id === s.id ? { ...x, headline: e.target.value } : x)))}
                  />
                  <input
                    className="input"
                    placeholder="Dòng phụ (tuỳ chọn)"
                    value={s.subline}
                    onChange={(e) => setShots((p) => p.map((x) => (x.id === s.id ? { ...x, subline: e.target.value } : x)))}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Btn variant="ghost" onClick={() => move(i, -1)} aria-label="Lên">↑</Btn>
                  <Btn variant="ghost" onClick={() => move(i, 1)} aria-label="Xuống">↓</Btn>
                  <Btn variant="ghost" onClick={() => {
                      setShots((p) => p.filter((x) => x.id !== s.id));
                      setUploadMsg(null);
                    }} aria-label="Xoá">✕</Btn>
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section n={3} title="Tự động chỉnh sửa screenshot & xuất mọi kích thước" desc="Nền gradient theo màu thương hiệu, khung thiết bị, caption. Xuất JPEG không alpha (Apple & Google đều chấp nhận).">
        <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
          <div className="space-y-4 text-sm">
            <div>
              <span className="font-medium">Template ({LAYOUTS.length})</span>
              <div className="mt-2 grid grid-cols-4 gap-2">
                {LAYOUTS.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    title={l.desc}
                    onClick={() => setStyle({ ...style, layout: l.id })}
                    className={`overflow-hidden rounded-md border-2 text-left ${style.layout === l.id ? "border-indigo-600" : "border-transparent hover:border-zinc-300"}`}
                  >
                    {thumbs[l.id] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={thumbs[l.id]} alt={l.name} className="w-full" />
                    ) : (
                      <div className="aspect-[9/19] w-full bg-gradient-to-br from-indigo-500 to-purple-600" />
                    )}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-xs text-zinc-500">
                <b>{LAYOUTS.find((l) => l.id === style.layout)?.name}</b> — {LAYOUTS.find((l) => l.id === style.layout)?.desc}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["bgFrom", "Nền từ"],
                  ["bgTo", "Nền đến"],
                  ["textColor", "Chữ"],
                  ["frameColor", "Khung máy"],
                ] as const
              ).map(([k, l]) => (
                <label key={k} className="flex items-center gap-2">
                  <input type="color" value={style[k]} onChange={(e) => setStyle({ ...style, [k]: e.target.value })} />
                  {l}
                </label>
              ))}
            </div>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={style.showFrame} onChange={(e) => setStyle({ ...style, showFrame: e.target.checked })} />
              Vẽ khung thiết bị
            </label>
            {groups.map((g) => (
              <div key={g.store}>
                <div className="mb-1 font-medium">{g.store === "apple" ? "App Store" : "Google Play"}</div>
                {g.items.map((t) => (
                  <label key={t.id} className="flex items-start gap-2 py-0.5" title={t.note}>
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={!!targets[t.id]}
                      onChange={(e) => setTargets({ ...targets, [t.id]: e.target.checked })}
                    />
                    <span>
                      {t.label}
                      <span className="block text-xs text-zinc-500">
                        {t.width}×{t.height} — {t.note}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            ))}
            <Btn onClick={downloadScreenshots} disabled={!shots.length || !!busy} className="w-full">
              Tạo & tải screenshots (.zip)
            </Btn>
          </div>
          <div>
            <div className="mb-3 flex flex-wrap gap-1">
              {SCREENSHOT_TARGETS.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setPreviewTarget(t.id)}
                  className={`rounded-full px-3 py-1 text-xs ${previewTarget === t.id ? "bg-indigo-600 text-white" : "bg-zinc-100 dark:bg-zinc-800"}`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            {shots.length === 0 ? (
              <div className="flex h-64 items-center justify-center rounded-lg bg-zinc-50 text-sm text-zinc-400 dark:bg-zinc-800">
                Thêm screenshot ở bước 2 để xem trước
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                {previews.map((u, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={i} src={u} alt={`preview ${i + 1}`} className="w-full rounded-lg border shadow-sm" />
                ))}
              </div>
            )}
            {SCREENSHOT_TARGETS.find((t) => t.id === previewTarget)?.device.includes("tablet") ||
            previewTarget === "ipad-13" ? (
              <p className="mt-2 text-xs text-amber-600">
                Mẹo: Google/Apple khuyến nghị screenshot tablet hiển thị UI tablet thật. Nếu bạn chỉ có ảnh điện thoại, hệ thống đặt khung điện thoại lên nền tablet — hợp lệ nhưng nên bổ sung ảnh tablet khi có.
              </p>
            ) : null}
          </div>
        </div>
      </Section>

      <Section n={4} title="Icon & feature graphic chuẩn Apple / Google" desc="Apple 1024×1024 không alpha, không bo góc · Play 512×512 · Adaptive icon (108dp, vùng an toàn 66dp, monochrome) · Feature graphic 1024×500.">
        <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
          <div className="space-y-4 text-sm">
            <label className="block cursor-pointer rounded-lg border border-dashed border-zinc-400 px-4 py-3 text-center hover:bg-zinc-50 dark:hover:bg-zinc-800">
              Upload logo (PNG/SVG nền trong suốt)
              <input
                type="file"
                accept="image/png,image/svg+xml,image/webp,image/jpeg"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setLogo(await loadImage(await fileToDataUrl(f)));
                }}
              />
            </label>
            <div className="flex gap-2">
              <Btn variant="ghost" onClick={() => setLogo(null)} className="flex-1">
                Dùng chữ cái
              </Btn>
              <Btn onClick={genConcepts} disabled={!profile || !!busy} className="flex-1">
                AI gợi ý icon
              </Btn>
            </div>
            {!logo && (
              <label className="block">
                Chữ cái
                <input className="input mt-1" maxLength={2} value={iconStyle.monogram} onChange={(e) => setIconStyle({ ...iconStyle, monogram: e.target.value })} />
              </label>
            )}
            <label className="block">
              Kiểu nền
              <select className="input mt-1" value={iconStyle.bgType} onChange={(e) => setIconStyle({ ...iconStyle, bgType: e.target.value as IconStyle["bgType"] })}>
                <option value="gradient">Gradient</option>
                <option value="solid">Màu đơn</option>
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center gap-2">
                <input type="color" value={iconStyle.bgFrom} onChange={(e) => setIconStyle({ ...iconStyle, bgFrom: e.target.value })} />
                Nền 1
              </label>
              {iconStyle.bgType === "gradient" && (
                <label className="flex items-center gap-2">
                  <input type="color" value={iconStyle.bgTo} onChange={(e) => setIconStyle({ ...iconStyle, bgTo: e.target.value })} />
                  Nền 2
                </label>
              )}
              {!logo && (
                <label className="flex items-center gap-2">
                  <input type="color" value={iconStyle.monogramColor} onChange={(e) => setIconStyle({ ...iconStyle, monogramColor: e.target.value })} />
                  Chữ
                </label>
              )}
            </div>
            <label className="block">
              Kích thước logo: {Math.round(iconStyle.logoScale * 100)}%
              <input
                type="range"
                min={0.3}
                max={0.95}
                step={0.01}
                className="w-full"
                value={iconStyle.logoScale}
                onChange={(e) => setIconStyle({ ...iconStyle, logoScale: Number(e.target.value) })}
              />
            </label>
            <Btn onClick={downloadIcons} className="w-full">
              Tải bộ icon (.zip)
            </Btn>
          </div>
          <div className="space-y-4">
            {conceptErr && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{conceptErr}</p>}
            {concepts.length > 0 && (
              <div>
                <div className="mb-2 text-sm font-medium">Ý tưởng từ Claude — bấm để dùng</div>
                <div className="grid grid-cols-3 gap-3">
                  {concepts.map((c, i) => (
                    <button key={i} onClick={() => pickConcept(c)} className="rounded-lg border p-2 text-left text-xs hover:ring-2 hover:ring-indigo-500">
                      <div
                        className="aspect-square w-full rounded-[22%] bg-cover"
                        style={{ background: `linear-gradient(135deg, ${c.backgroundFrom}, ${c.backgroundTo})` }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={svgToDataUrl(c.foregroundSvg)} alt={c.name} className="h-full w-full" />
                      </div>
                      <div className="mt-1 font-medium">{c.name}</div>
                      <div className="text-zinc-500">{c.rationale}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {iconResult && (
              <>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  {iconResult.previews
                    .filter((p) => !p.label.startsWith("Feature"))
                    .map((p) => (
                      <figure key={p.label} className="text-center text-xs text-zinc-500">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={p.url} alt={p.label} className="mx-auto w-full max-w-[160px] rounded border" />
                        <figcaption className="mt-1">{p.label}</figcaption>
                      </figure>
                    ))}
                </div>
                {iconResult.previews
                  .filter((p) => p.label.startsWith("Feature"))
                  .map((p) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={p.label} src={p.url} alt={p.label} className="w-full max-w-xl rounded border" />
                  ))}
                <ul className="space-y-1 text-sm">
                  {iconResult.checks.map((c) => (
                    <li key={c.label} className={c.ok ? "text-emerald-700" : "text-red-600"}>
                      {c.ok ? "✓" : "✕"} {c.label} <span className="text-zinc-500">— {c.detail}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      </Section>

      <Section n={5} title="Gợi ý nội dung listing bằng Claude" desc="Tiêu đề, subtitle / short description, mô tả đầy đủ, keywords iOS — tự kiểm tra giới hạn ký tự của từng store.">
        <div className="flex flex-wrap items-center gap-2">
          <select className="input w-auto" value={lang} onChange={(e) => setLang(e.target.value)}>
            {LANGS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
            {!LANGS.some(([v]) => v === lang) && <option value={lang}>{lang}</option>}
          </select>
          <Btn onClick={genListing} disabled={!profile || !!busy}>
            {listing ? "Viết lại" : "Tạo nội dung"}
          </Btn>
          {listing && (
            <>
              <Btn variant="ghost" onClick={applyCaptions} disabled={!shots.length}>
                Dùng caption AI cho screenshot
              </Btn>
              <Btn variant="ghost" onClick={() => download(new Blob([listingText(listing)], { type: "text/plain" }), "listing.txt")}>
                Tải listing.txt
              </Btn>
            </>
          )}
          {!profile && <span className="text-sm text-zinc-500">Cần app-profile.json ở bước 2.</span>}
        </div>
        {listingErr && <p className="mt-3 rounded bg-red-50 p-2 text-sm text-red-700">{listingErr}</p>}
        {listing && (
          <div className="mt-5 grid gap-6 md:grid-cols-2">
            <div className="space-y-3">
              <h3 className="font-semibold">App Store</h3>
              <Field label="App Name" value={listing.apple.appName} max={LIMITS.apple.appName} onChange={(v) => setListing({ ...listing, apple: { ...listing.apple, appName: v } })} />
              <Field label="Subtitle" value={listing.apple.subtitle} max={LIMITS.apple.subtitle} onChange={(v) => setListing({ ...listing, apple: { ...listing.apple, subtitle: v } })} />
              <Field label="Keywords" value={listing.apple.keywords} max={LIMITS.apple.keywords} onChange={(v) => setListing({ ...listing, apple: { ...listing.apple, keywords: v } })} />
              <Field label="Promotional Text" rows={3} value={listing.apple.promotionalText} max={LIMITS.apple.promotionalText} onChange={(v) => setListing({ ...listing, apple: { ...listing.apple, promotionalText: v } })} />
              <Field label="Description" rows={12} value={listing.apple.description} max={LIMITS.apple.description} onChange={(v) => setListing({ ...listing, apple: { ...listing.apple, description: v } })} />
            </div>
            <div className="space-y-3">
              <h3 className="font-semibold">Google Play</h3>
              <Field label="Title" value={listing.google.title} max={LIMITS.google.title} onChange={(v) => setListing({ ...listing, google: { ...listing.google, title: v } })} />
              <Field label="Short description" rows={2} value={listing.google.shortDescription} max={LIMITS.google.shortDescription} onChange={(v) => setListing({ ...listing, google: { ...listing.google, shortDescription: v } })} />
              <Field label="Full description" rows={16} value={listing.google.fullDescription} max={LIMITS.google.fullDescription} onChange={(v) => setListing({ ...listing, google: { ...listing.google, fullDescription: v } })} />
              {listing.tips.length > 0 && (
                <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                  <div className="font-medium">Gợi ý cho app của bạn</div>
                  <ul className="mt-1 list-disc pl-5">
                    {listing.tips.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}
      </Section>

      <div className="flex justify-end">
        <Btn onClick={downloadAll} disabled={!!busy} className="px-6 py-3 text-base">
          Tải trọn bộ Store Kit (.zip)
        </Btn>
      </div>
    </div>
  );
}
