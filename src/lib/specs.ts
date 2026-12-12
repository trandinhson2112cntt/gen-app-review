// Official store asset specs (verified Dec 2026).
// Apple: https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications
// Google: https://support.google.com/googleplay/android-developer/answer/9866151

export type DeviceKind = "iphone" | "ipad" | "android-phone" | "android-tablet";

export interface ScreenshotTarget {
  id: string;
  store: "apple" | "google";
  label: string;
  width: number;
  height: number;
  device: DeviceKind;
  folder: string;
  note: string;
}

export const SCREENSHOT_TARGETS: ScreenshotTarget[] = [
  {
    id: "ios-6.9",
    store: "apple",
    label: 'iPhone 6.9" (Dynamic Island, large)',
    width: 1320,
    height: 2868,
    device: "iphone",
    folder: "apple/iphone-6.9in_1320x2868",
    note: "Kích thước iPhone lớn nhất. Apple tự scale xuống cho các iPhone nhỏ hơn nếu thiếu.",
  },
  {
    id: "ios-6.5",
    store: "apple",
    label: 'iPhone 6.5" (Face ID, large)',
    width: 1284,
    height: 2778,
    device: "iphone",
    folder: "apple/iphone-6.5in_1284x2778",
    note: "Bắt buộc nếu KHÔNG cung cấp 6.9\".",
  },
  {
    id: "ios-6.3",
    store: "apple",
    label: 'iPhone 6.3" (Dynamic Island, medium)',
    width: 1206,
    height: 2622,
    device: "iphone",
    folder: "apple/iphone-6.3in_1206x2622",
    note: "Apple yêu cầu ít nhất 1 screenshot cho nhóm này nếu app chạy trên iPhone.",
  },
  {
    id: "ipad-13",
    store: "apple",
    label: 'iPad 13"',
    width: 2064,
    height: 2752,
    device: "ipad",
    folder: "apple/ipad-13in_2064x2752",
    note: "Bắt buộc nếu app hỗ trợ iPad.",
  },
  {
    id: "android-phone",
    store: "google",
    label: "Android phone (9:16)",
    width: 1080,
    height: 1920,
    device: "android-phone",
    folder: "google-play/phone_1080x1920",
    note: "Tối thiểu 2 ảnh; khuyến nghị ≥4 ảnh ≥1080px để được đề xuất dạng lớn.",
  },
  {
    id: "android-tablet-7",
    store: "google",
    label: 'Android 7" tablet (9:16)',
    width: 1440,
    height: 2560,
    device: "android-tablet",
    folder: "google-play/tablet-7in_1440x2560",
    note: "Màn hình lớn: 1080–7680px, tỉ lệ 9:16, nên có ≥4 ảnh. Foldable dùng chung slot tablet.",
  },
  {
    id: "android-tablet-10",
    store: "google",
    label: 'Android 10" tablet (9:16)',
    width: 2160,
    height: 3840,
    device: "android-tablet",
    folder: "google-play/tablet-10in_2160x3840",
    note: "Màn hình lớn: 1080–7680px, tỉ lệ 9:16, nên có ≥4 ảnh. Chromebook có thể dùng ảnh landscape 16:9.",
  },
];

export const LIMITS = {
  apple: {
    appName: 30,
    subtitle: 30,
    promotionalText: 170,
    description: 4000,
    keywords: 100,
    screenshotsPerSize: 10,
  },
  google: {
    title: 30,
    shortDescription: 80,
    fullDescription: 4000,
    screenshotsPerType: 8,
  },
} as const;

export const ICON_SPECS = {
  appleStoreIcon: { size: 1024, alpha: false, note: "PNG 1024×1024, vuông, KHÔNG alpha, KHÔNG bo góc (iOS tự bo)." },
  playStoreIcon: { size: 512, maxBytes: 1024 * 1024, note: "PNG 32-bit 512×512, ≤1024KB, full-bleed vuông (Play tự bo góc & đổ bóng)." },
  adaptive: {
    canvasDp: 108,
    safeZoneDp: 66,
    densities: [
      { name: "mdpi", scale: 1 },
      { name: "hdpi", scale: 1.5 },
      { name: "xhdpi", scale: 2 },
      { name: "xxhdpi", scale: 3 },
      { name: "xxxhdpi", scale: 4 },
    ],
    legacyDp: 48,
  },
  featureGraphic: { width: 1024, height: 500, note: "JPEG hoặc PNG 24-bit (không alpha) 1024×500." },
} as const;
