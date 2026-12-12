# Store Asset Studio

Web app giúp dev chưa có kinh nghiệm chuẩn bị trọn bộ tài nguyên để phát hành app lên **App Store** và **Google Play**.

## Luồng sử dụng
1. **Tạo `app-profile.json`**: copy prompt trong app, chạy bằng Claude Code / Cursor tại thư mục project app. Agent đọc code và xuất profile (tên, tính năng, màu thương hiệu, màn hình chính, đối tượng, category). Spec: `src/lib/profile.ts`.
2. **Upload profile + vài screenshot thật** (phone; thêm ảnh iPad/tablet nếu có).
3. **Tự động chỉnh sửa screenshot**: nền gradient theo brand, khung thiết bị, caption từ tính năng. Xuất đủ kích thước:
   - Apple: iPhone 6.9" 1320×2868, 6.5" 1284×2778, 6.3" 1206×2622, iPad 13" 2064×2752
   - Google Play: phone 1080×1920, tablet 7" 1440×2560, tablet 10" 2160×3840 (9:16; foldable dùng chung slot tablet)
   - JPEG, không alpha.
4. **Icon**: upload logo, dùng chữ cái, hoặc để Claude gợi ý 3 concept SVG.
   - Apple 1024×1024 PNG RGB (không alpha, không bo góc) + `AppIcon.appiconset` cho Xcode
   - Play Store 512×512 PNG 32-bit (≤1MB) + feature graphic 1024×500
   - Android adaptive icon (foreground/background/monochrome, mdpi→xxxhdpi, logo trong vùng an toàn 66dp) + legacy `ic_launcher` / `ic_launcher_round`
5. **Listing text bằng AI của chính user** (Claude hoặc OpenAI): App name/subtitle/promotional text/description/keywords (iOS, 100 ký tự) và title/short/full description (Play). Server tự kiểm tra giới hạn ký tự và nhờ Claude sửa nếu vượt.
6. Tải **Store Kit .zip** gồm tất cả + README hướng dẫn upload.

Mọi xử lý ảnh chạy trong trình duyệt (canvas); chỉ phần AI gọi server.

## AI: dùng API key của chính user (BYOK)
- Ở mục **"AI của bạn"**, user chọn **Claude (Anthropic)** hoặc **OpenAI (GPT / Codex)**, dán API key và chọn model (mặc định `claude-opus-5-5` / `gpt-6.2-astra`, có thể gõ tên model khác).
- Key lưu trong `localStorage` của trình duyệt (bỏ tick "Nhớ key" để không lưu), được gửi kèm header `x-ai-key` cho từng request tới API route của app, rồi app gọi nhà cung cấp. Server không lưu, không log key.
- Cursor không có API key công khai cho app bên thứ ba; gói thuê bao ChatGPT / Claude.ai cũng không kèm API key. User cần key API từ console.anthropic.com hoặc platform.openai.com.
- Tuỳ chọn: chủ server có thể đặt `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` làm key dự phòng khi user không nhập key.

## Chạy local
```bash
npm install
npm run dev   # http://localhost:3000 — nhập key trong giao diện
```

## Nguồn spec
- Apple: https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications
- Google: https://support.google.com/googleplay/android-developer/answer/9866151

## Deploy lên Cloudflare Workers
Dùng [OpenNext for Cloudflare](https://opennext.js.org/cloudflare) (đã cấu hình sẵn `wrangler.jsonc`, `open-next.config.ts`).
```bash
npx wrangler login                          # hoặc đặt CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID
npx wrangler secret put ANTHROPIC_API_KEY   # (tuỳ chọn) key dự phòng khi user không nhập key
npm run deploy                              # build + deploy → https://gen-app-review.<subdomain>.workers.dev
```
Xem thử bằng runtime Workers trên máy: `npm run preview`.
Hoặc nối repo GitHub trong Cloudflare dashboard (Workers & Pages → Create → Import a repository) với build command `npx opennextjs-cloudflare build` và deploy command `npx opennextjs-cloudflare deploy`.
