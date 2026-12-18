# ADR-002：手機網頁版列為正式支援平台

- **狀態**：已拍板（2026-12-14）
- **決策者**：創意總監 / 製作人
- **相關**：ADR-001、`docs/specs/m36-mobile-touch.md`、PR #22（`f246566`）

---

## 1. 背景

ADR-001 的目標平台為 Steam（PC / Steam Deck）加上網頁 Demo（Cloudflare Pages / itch.io）。M3.6 以插單方式完成了手機觸控體驗 2.0（直向單手四分頁抽屜、橫向適配、雙指縮放拖曳、兩段式預覽確認、PWA manifest），但當時沒有 Spec 和 ADR，平台定位不明，後續 UI 改動是否要顧及手機版沒有依據。

## 2. 決策

1. **手機網頁版（直向與橫向觸控）列為 Web Demo 的正式支援平台**，與桌面 1280×720、Steam Deck 1280×800 同級。
2. 所有觸及 `index.html`、`src/style.css`、`src/ui/**`、`src/main.ts` 輸入處理或 `src/render/**` 鏡頭的 PR，L5 必須同時通過 `tests/visual/vertical-slice.spec.ts`（桌面／Deck）與 `tests/visual/mobile-responsive.spec.ts`（手機）。
3. 不規劃原生 iOS / Android App；PWA manifest 只是加分項，不另外維護商店上架流程。
4. Headless Core 不受影響：觸控、鏡頭與版面只存在於 UI / 渲染層，仍透過標準 `Command` 改動狀態。

## 3. 後果

- **正面**：Web Demo 的導流管道擴大到手機；平台定位明確，Agent 不會在 UI 改動時忽略手機版。
- **負面**：每個 UI PR 的 L5 成本增加（截圖數量變成約 2 倍）；CSS 斷點維護負擔上升。
- **緩解**：CI 的 L5 只在 UI / 渲染 / 截圖路徑有變動時才執行（見 AGENTS.md §6.1）。
