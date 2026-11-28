# App spec: screens, states, devices, deploy

## Screens
1. **Start** (`app/start.ts`). See DESIGN.md#start for layout. Contains: wordmark, the big title, the 3-step gesture strip (line drawings of the hand: chạm, mở, mở hết), primary button `Bật camera`, one privacy line `Hình ảnh chỉ được xử lý trên máy này.` A live fire (the real effect, demo mode, low tier) burns on the start screen and follows the pointer/finger, so the page shows the product before camera permission. It sleeps when the tab is hidden.
2. **Loading**: after tap: real progress of wasm + model download (bytes) shown as a thin progress line + `Đang tải mô hình… 42%`. Cached loads skip straight through.
3. **Run** (`app/run.ts`): full-bleed camera + effects. Minimal chrome: wordmark top-left (small), settings button top-right, camera switch button (only if >1 camera), the readout bottom-left (DESIGN.md#readout). First run only: the gesture strip appears small at the bottom and fades after the first successful ignite. No other hints.
4. **Settings sheet**: `Âm thanh` (switch), `Camera` (Trước/Sau), `Chất lượng` (Tự động/Cao/Vừa/Thấp), `Hiện khung tay` (switch), `Độ mượt` (Mượt/Cân bằng/Nhạy), `Gỡ lỗi` (opens debug panel: stats, filter sliders, worker mode, `Ghi 5 giây`). Saved via safe storage.

## Error and edge states (each a calm full screen with one action)
| Case | Text | Action |
|---|---|---|
| Permission denied | `Chưa có quyền dùng camera.` + short how-to for this browser | `Thử lại` |
| No camera | `Không tìm thấy camera.` | `Thử lửa bằng chuột` / `Thử lửa bằng tay chạm` → demo mode |
| Camera busy | `Camera đang được ứng dụng khác dùng.` | `Thử lại` |
| No WebGL2 | `Trình duyệt này chưa hỗ trợ hiệu ứng.` | `Mở bằng trình duyệt khác` (copy link) |
| In-app browser (Zalo, Facebook, Messenger, TikTok) where camera fails | `Camera không chạy trong ứng dụng này.` | `Sao chép liên kết` + `Mở bằng trình duyệt` |
| Not HTTPS (dev only) | console warning | — |
| Model load failed | `Không tải được mô hình.` | `Thử lại` |
| No hand for 6 s on run screen | the gesture strip fades back in | — |
Demo mode (pointer-driven fire, same as Fire Lab input) is always reachable, so the app is never a dead end.

## Devices
- Targets: recent iPhone Safari (iOS 16+), Android Chrome (mid-range 2021+), desktop Chrome/Edge/Firefox/Safari, iPad. Portrait and landscape.
- Use tools/web-ui-kit: boot.js first in `<head>`, `--vh100`, safe areas, `Boot.onPause`. Run `npm run check:devices` (wraps check_devices.mjs) on start screen and run screen in demo mode before finishing UI phases.
- iOS: `playsinline muted autoplay` on the video; resume camera after returning from background; audio unlock on first tap.
- Keep the screen awake while running (`navigator.wakeLock` where available, released on hide).
- Rotation: rebuild cover-fit mapping and sim buffers without losing the fire state abruptly.

## PWA and caching
- manifest + full icon set (DESIGN.md#icons), service worker caching app shell, wasm and model with a version key so the second visit works offline. Cache-bust with `?v=<build>` for in-app browsers.

## Deploy
- `.github/workflows/deploy.yml`: on push to main, job runs only if the head commit message contains `[deploy]`. Steps: checkout, setup-node (LTS), `npm ci`, `npm run fetch-models`, `npm test`, `npm run build`, upload Pages artifact, deploy.
- Vite `base: '/trackin/'`. URL: `https://harieedawwn.github.io/trackin/` (lab at `/trackin/lab.html`).
- One-time user step: repo Settings → Pages → Source: GitHub Actions.
