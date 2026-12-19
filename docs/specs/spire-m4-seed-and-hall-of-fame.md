# Gate 2 Spec：`Spire M4 收尾 — Seed 分享碼與歷史通關殿堂（Hall of Fame）`

- **狀態**：已核准（2026-12-19，人類 Gate 2 核准）
- **所屬里程碑**：Spire M4 收尾（完成後將 Spire M4 狀態正式改為 ✅ 完成）
- **QA 風險分級**：**完整 QA**（新增 `src/core/seed-code.ts` 與 `src/platform/storage.ts` 新儲存槽 `hall_of_fame`，並觸及主選單／結算 UI 與手機版面）
- **對應分支**：`feat/spire-m4-seed-and-hof`

---

## 1. 為什麼現在做

Spire M4 藍圖要求的 10 個星界事件與稜鏡黑市已於 PR #7 合併，但「Seed 分享碼」與「歷史通關殿堂（Hall of Fame）」尚未實作，導致 M4 仍標記為未完成。補齊這兩項後，Spire 的「開局 100% 開放、以 Ascension 1–10 ＋ Seed 分享復盤 ＋ 通關殿堂驅動重玩」核心設計支柱才算完整落地。

---

## 2. 範圍

### 範圍內（In Scope）
1. **結構化 Seed 分享碼模組（`src/core/seed-code.ts`，純 Headless，無 DOM/時間依賴）**：
   - 編碼格式：`SOP-A<0..10>-<LORD3>-<BASE36_SEED>`（例：`SOP-A0-ARC-WFR3`），其中 3 碼領主代號：`ARC`（architect）、`ALC`（alchemist）、`GEO`（geometer）、`GAM`（gambler）；`BASE36_SEED` 為大寫 36 進位無號 32-bit 整數（短小好記）。
   - 解析函式 `parseSeedShareInput(raw: string)`：
     - 完整支援結構化分享碼（不分大小寫、忽略前後空白），回傳 `{ seed, lordId?, ascension?, rawCode }`。
     - 向下相容純數字種子（如 `20260101`）與任意非空字串（以確定性 FNV-1a 32-bit 雜湊轉為合法正整數 Seed）。
     - 支援從 URL query 參數 `?seed=<code-or-num>` 解析並預填主選單輸入框。
2. **歷史通關殿堂儲存層（`src/platform/storage.ts`）**：
   - 新增獨立儲存槽 `SAVE_SLOT_HALL_OF_FAME = 'hall_of_fame'`（透過 `PlatformAdapter` 讀寫，不破壞既有存檔槽）。
   - 每筆 `HallOfFameEntry` 含：
     - `id: string`、`recordedAt: string`（ISO 時間字串，由 UI/platform 層注入，不進入 `src/core/`）
     - `victory: boolean`、`seed: number`、`shareCode: string`
     - `lordId: LordId`、`ascension: number`
     - `actReached: number`（1..3）、`floorsCleared: number`（0..27）
     - `hpRemaining: number`、`maxHp: number`、`totalKills: number`
     - `primaryColor: GemColor`、`towerCount: number`、`relicCount: number`
     - `slatesPlaced: number`、`checkpointsPlaced: number`
   - 上限保留 **30 筆**（最新優先排序，超過 30 筆自動裁切最舊的戰敗紀錄，優先保留高 Ascension 通關紀錄），含完整反序列化防呆驗證。
   - 新增 `buildHallOfFameEntry(state, recordedAt)` 純組裝函式與 `loadHallOfFame` / `recordHallOfFameRun` / `clearHallOfFame`。
3. **UI 整合（`src/ui/screens.ts`、`src/main.ts`、`src/style.css`）**：
   - **主選單**：
     - 種子輸入框升級為支援「結構化分享碼（如 `SOP-A0-ARC-WFR3`）或純數字／文字種子」，輸入結構化分享碼並開始 Spire 局時自動套用對應的領主與 Ascension（不覆寫未解鎖限制外，Spire 開局 100% 開放皆可直接套用）。
     - 若網址帶 `?seed=...`，載入主選單時自動預填輸入框並顯示提示。
     - 新增「🏆 通關殿堂」按鈕，開啟殿堂 Modal。
   - **歷史通關殿堂 Modal**：
     - 頂部顯示總覽統計（通關數／總紀錄數、最高通關 Ascension、最佳層數）與篩選切換（全部／僅通關）。
     - 每筆卡片顯示：勝敗徽章、領主＋`A<n>`、Act／層數與餘血、主力色、遺物數、石板／中繼點數、分享碼，並附「📋 複製分享碼」與「▶ 復盤此局」按鈕（一鍵以同 Seed／領主／Ascension 開啟新局）。
     - 手機直向／橫向響應式版面適配（單欄捲動卡片，無水平溢出）。
   - **結算畫面（`renderSummaryModal`）**：
     - 結算時自動將該場 Spire 對局寫入 `hall_of_fame`（每場僅寫入一次，避免重複計錄）。
     - 顯示本局結構化 Seed 分享碼，新增「📋 複製分享碼」與「🔗 複製分享連結」按鈕（含複製成功回饋）。

### 範圍外（Out of Scope）
- 不調整遊戲數值平衡（不動 `src/data/*.json`，`CONFIG_HASH` 維持 `90db0ebc`）。
- 不實作雲端排行榜或多人連線（維持純單機本地／未來 Steam Cloud 透過 `PlatformAdapter` 同步）。
- 不更新 L5 黃金截圖基線（僅確認既有視覺與手機版面 E2E 不退化）。

---

## 3. 規則與實作細節

- **Headless 邊界**：`src/core/seed-code.ts` 嚴禁使用 `Date.now()`、`window`、`navigator`、`URLSearchParams`；時間戳與剪貼簿／URL 解析一律留在 `src/platform/` 與 `src/ui/`、`src/main.ts`。
- **防重複寫入**：於 `src/main.ts` 結算記錄旗標 `hasRecordedCurrentRun` 確保同一局只寫入 1 筆 `hall_of_fame` 紀錄。
- **保留策略（30 筆上限）**：新紀錄寫入後若超過 30 筆，先淘汰最舊的 `victory === false` 紀錄；若全為勝利紀錄，保留最高 `ascension` 與最新紀錄，淘汰最舊且最低 `ascension` 者。

---

## 4. 驗收條件

- [ ] **（L1）** `npm run verify:l1` 通過（`tsc --noEmit` + `eslint` + `vite build` + single-file dist check，0 錯誤）。
- [ ] **（L2）** `npm run test:unit` 全數通過，含新增單元測試：
  - `tests/unit/spire-m4-seed-and-hof.test.ts`：涵蓋分享碼編解碼往返、大小寫／純數字／文字雜湊相容、非法輸入防呆、`hall_of_fame` 讀寫與 30 筆保留淘汰策略、壞 JSON 復原。
- [ ] **（L4）** `npm run test:bot` 維持 0 崩潰、0 軟鎖、0 不變量違規。
- [ ] **（L5）** 若本機 Playwright 可用，跑 `tests/visual/mobile-responsive.spec.ts` 確認桌面與手機版面無破版／溢位。
- [ ] **（正式程式碼行數）** `src/**/*.ts` + `src/**/*.css` 增刪行數 ≤ 600 行。
- [ ] **（Gate 5 人類試玩重點）**：
  1. 結算畫面複製分享碼與分享連結，在主選單貼上（或用 `?seed=...` 開啟）確認能精準還原同領主、Ascension 與相同尖塔路線圖。
  2. 開啟主選單「🏆 通關殿堂」，檢查卡片資訊、篩選切換與「▶ 復盤此局」按鈕在桌面與手機寬度下皆流暢無溢位。

---

## 5. 切片規劃

- 預估正式程式碼增刪：約 **420–520 行**（`seed-code.ts` ~95 行、`storage.ts` ~115 行、`screens.ts` ~160 行、`main.ts` ~75 行、`style.css` ~60 行），單一 PR 即可完成（≤ 600 行軟上限）。

---

## 6. 風險與回滾

- **是否變動 `CONFIG_HASH`**：否（維持 `90db0ebc`）。
- **是否影響存檔相容性**：否（新增獨立 `hall_of_fame` 槽位，不影響 `active_run`、`settings`、`run_stats`、`meta_progression`）。
- **剪貼簿權限風險**：部分瀏覽器非 HTTPS 環境下 `navigator.clipboard` 可能拒絕，須提供 fallback（`execCommand('copy')` 或提示手動複製）。
- **回滾方式**：還原單一 PR 即可；`hall_of_fame` 槽位為獨立鍵，不影響既有存檔。
