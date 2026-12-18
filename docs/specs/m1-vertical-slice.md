# Feature Spec: Track B — M1 垂直切片（Vertical Slice + Auto-Save + L5 Playwright）

- **里程碑**：`M1（垂直切片）`
- **狀態**：**待 Gate 2 核准**
- **前置依據**：`AGENTS.md`、`docs/03-tech-spec-and-architecture.md`、`docs/specs/m0-foundation.md`（M0 已於 `acc8f37` 通過 Gate 5）

---

## 1. 目標與嚴格範圍邊界

### 本次要做（In-Scope）
打通 Steam / Web 正式版所需的**完整單局生命週期垂直切片**：
`標題主選單（新局 / 繼續存檔 / 設定）→ 完整雙圖遊玩＋自動存檔 → 勝負結算＋歷史摘要 → 再開新局／返回標題`，並補齊 6 層驗證金字塔的 **L5（Playwright 無頭截圖視覺回歸測試與 Golden Baselines）**。

### 明確不做（Non-Goals — 嚴禁偷渡）
- ❌ 不新增 Map 3、新規則核心、新遺物，也不改動任何既有戰鬥/經濟平衡數值（留待 **M2 Alpha**）。
- ❌ 不實作開局領主、12 格局外平滑天賦樹與 Ascension 1–10（留待 **M2 Alpha**）。
- ❌ 不更換 PixiJS v8 或製作正式美術圖檔／特效（維持清晰 Greybox，留待 **M3**）。
- ❌ 不實作多語系 i18n 或 Electron Steamworks 打包（留待 **M4**）。

---

## 2. 功能規格與邊界條件

### 2.1 標題主選單與設定介面（`src/ui/screens.ts`）
- **狀態切換**：表現層維護單純的畫面狀態 `screen: 'title' | 'playing'`（不污染 Headless `GameState`）。
  - 一般啟動進入 `'title'` 標題畫面（呈現遊戲名稱、版本與歷史最佳戰績摘要）；
  - `?testMode=1` 預設可由 `window.__GAME_DRIVER__` 精準切換 `showTitle()` / `startNewRun(seed)` / `loadSavedRun()`，消除任何非確定性動畫等待。
- **標題畫面操作**：
  1. **「▶ 繼續上次進度」**：僅在 `platform.loadSave('active_run')` 存在且通過 `deserializeState()` 驗證時顯示，附帶進度摘要（地圖名稱、第 X 波、剩餘 HP、金幣）。若偵測到損毀或舊版存檔，顯示友善提示（「偵測到舊版或損毀存檔，已安全重設」）、清除壞檔並保持可開新局，**絕不拋錯白屏**。
  2. **「✨ 開始新局」**：支援使用自動隨機種子（或手動輸入正整數種子以便重現／除錯）；若已有進行中存檔，直接開新局會覆寫 `active_run`。
  3. **「⚙ 設定」彈窗**：
     - 音效開關與主音量（`0%–100%`）
     - 預設戰鬥倍速（`1x / 2x / 4x`）
     - 清除本地存檔與統計按鈕（需二次點擊確認防誤觸）
     - 所有偏好透過 `platform.writeSave('settings', ...)` 持久化。
- **局內導覽與結算強化**：
  - 頂部列新增「☰ 主選單」按鈕（點擊先執行安全存檔後返回標題畫面，隨時可點「繼續」無縫接關）。
  - 結算畫面（`VICTORY` / `DEFEAT`）提供「↻ 同種子重挑」、「✨ 換新種子再戰」與「☰ 返回主選單」三個明確出口。

### 2.2 自動存檔與無損續玩（Auto-Save via `PlatformAdapter`）
- **存檔時機（事件觸發，禁止戰鬥中每幀寫入）**：
  - 每次 `dispatchCommand` 成功且 `state.phase` 處於 `PLACE_5`、`PREP` 或 `REWARD` 時，自動呼叫 `platform.writeSave('active_run', serializeState(state))`。
  - 戰鬥中（`COMBAT`）僅於波次結算切換回 `PLACE_5`/`REWARD` 時自動存檔，避免每幀 I/O 負擔與半波狀態抖動。
  - 進入 `VICTORY` 或 `DEFEAT` 時：
    1. 立即呼叫 `platform.clearSave('active_run')`（防止下次點「繼續」卡在結算畫面）；
    2. 更新 `run_stats` 紀錄（總遊玩局數、通關次數、最高到達地圖/波次、累計擊殺/跳階合成/鑲嵌次數）。
- **容錯不變量**：
  - `localStorage` 寫入失敗（無痕模式配額滿）不得中斷遊玩；
  - 存檔讀回必須通過 `deserializeState()`（含完整 `assertInvariants` 驗證）。

### 2.3 綠塔 `PIN_TOWER_HEX` 射程一致性補完（承接 M0 QA P2-1）
- 在 `src/core/build.ts` 的 `setTowerPinnedHex(state, towerId, coord)` 補上射程驗證：
  `coord !== null && hexDistance(t.coord, coord) > getTowerEffectiveRange(t)` → 回傳 `false` 拒絕釘選超射程格子。
- 確保 UI 文案（「點擊射程內任一六角格」）與 Core 規則 100% 一致，並補上單元測試。

### 2.4 L5 Playwright 無頭截圖視覺回歸（`tests/visual/`）
- **工具與指令**：
  - 安裝 `@playwright/test`（Chromium）並新增 `playwright.config.ts`。
  - `npm run test:visual`：啟動 `vite preview` 服務正式建置後的 `dist/index.html`，以確定性 `?testMode=1` 驅動驗證所有黃金基線圖（`maxDiffPixelRatio: 0.005`，關閉 CSS 游標閃爍與系統動畫抖動）。
  - `npm run test:visual:update`：僅供人類明確核准視覺變更時手動執行（`AGENTS.md` 嚴禁 AI 擅自覆寫基線）。
- **4 個核心視覺場景 × 雙解析度（PC 16:9 `1280×720` ＋ Steam Deck 16:10 `1280×800`）**：
  1. `01-title-screen`：標題主選單畫面（確認按鈕不重疊、排版置中不裁切）。
  2. `02-place5-candidates`：Map 1 首波放置 5 顆候選寶石（確認六角盤、即時路徑預覽線、五選一卡片完整呈現）。
  3. `03-combat-tick-120`：雙塔落地開波並以 `window.__GAME_DRIVER__.stepFrames(120)` 精準定格於第 120 幀（確認怪物、血條、HUD 數字與特效確定性渲染）。
  4. `04-tower-inspector`：選中已建塔且開啟覆蓋範圍高亮與塔檢視面板（確認側邊欄無爆框或截斷）。
- **端對端功能斷言（同一套 Playwright 測試）**：
  - 驗證「開始新局 → 放 5 格建塔 → 重新整理頁面（`page.reload()`）→ 點擊『繼續上次進度』→ `getStateHash()` 與重整前 100% 一致」！
  - 驗證全程 **0 Console Errors / 0 Page Errors**。
- **CI 整合（`.github/workflows/ci.yml`）**：
  - 新增獨立 `visual` Job（依賴 `verify` 通過後或平行執行）：安裝 Playwright Chromium → `npx vite build` → `npm run test:visual`；若截圖失敗自動上傳 `test-results/`（含原圖/新圖/Diff 紅標圖）為 GitHub Actions Artifact。

---

## 3. 模組與檔案變更計畫

- `src/core/build.ts`：補上 `setTowerPinnedHex` 射程檢查。
- `src/platform/storage.ts`（新增）：封裝 `ActiveRunStorage`、`UserSettings`（音量/靜音/預設倍速）與 `RunStats` 讀寫與損毀復原（全面經由 `PlatformAdapter`，不直接碰 `localStorage`）。
- `src/audio.ts`：支援主音量係數 `volume`（`0..1`）與設定同步。
- `src/ui/screens.ts`（新增）：標題畫面、設定彈窗與增強版結算畫面 DOM 元件。
- `src/main.ts` & `index.html` & `src/style.css`：串接主選單切換、自動存檔鉤子、設定同步與擴充 `window.__GAME_DRIVER__`（`showTitle()`, `startNewRun(seed)`, `continueSavedRun()`, `getScreen()`）。
- `tests/unit/core.test.ts` & `tests/unit/storage.test.ts`（新增）：補上綠塔超射程釘選拒絕測試、存檔/壞檔復原/設定與統計持久化單元測試（以 in-memory mock `PlatformAdapter` 跑在純 Node）。
- `playwright.config.ts` & `tests/visual/vertical-slice.spec.ts` & Golden PNGs：L5 雙解析度無頭視覺回歸＋真實重整續玩 E2E 測試。
- `.github/workflows/ci.yml`：加入 L5 `visual` CI Job 與失敗 Diff Artifact 上傳。

---

## 4. 驗收標準（Gate 3 & Gate 4）

1. **L1 (`npm run verify:l1`)**：`tsc --noEmit` + `eslint .` + `vite build` + `tests/verify-dist.mjs` 全綠。
2. **L2 (`npm run test:unit`)**：既有 16 項測試全通過，加上 `setTowerPinnedHex` 射程檢查與 `PlatformAdapter` 存檔/壞檔復原/設定持久化測試全綠。
3. **L3 (`npm run test:balance`)**：40 場雙圖模擬 0 Crash / 0 Softlock，數據與 M0 基線一致（確認無平衡漂移）。
4. **L4 (`npm run test:bot`)**：Fuzz Monkey + Heuristic Bot 0 Crash / 0 Invariant Violation / 0 Softlock。
5. **L5 (`npm run test:visual`)**：4 場景 × 雙解析度（`1280×720` & `1280×800`）全部通過（0 Console Errors），且 `page.reload()` 自動存檔續玩前後 `hashState` 100% 一致。
6. **GitHub Actions CI**：L1–L5 全綠。

---

## 5. 實作任務切分（交給 `03-implementer`）

1. **Step 1**：補上 `setTowerPinnedHex` 射程檢查與單元測試。
2. **Step 2**：實作 `src/platform/storage.ts`（`active_run`、`settings`、`run_stats` 與損毀自癒）與對應純 Node Vitest 測試。
3. **Step 3**：升級 `src/audio.ts` 支援音量倍率；建立 `src/ui/screens.ts`（標題頁、設定彈窗、結算強化）與對應 CSS。
4. **Step 4**：整合進 `index.html` 與 `src/main.ts`（主循環切換、自動存檔、擴充 `?testMode=1` `window.__GAME_DRIVER__`）。
5. **Step 5**：安裝 `@playwright/test` + Chromium，建立 `playwright.config.ts` 與 `tests/visual/vertical-slice.spec.ts`，產生首次 M1 黃金截圖基線並於雙解析度驗證通過。
6. **Step 6**：更新 `.github/workflows/ci.yml` 加入 L5 `visual` Job，本地全跑 L1–L5 全綠，更新交接檔並開 PR 交由獨立 QA（Gate 4）審查。

---

## 6. Gate 2 核准紀錄

- **狀態**：`[x] 核准進入實作` / `[ ] 需修改`
- **核准人**：創意總監 / 製作人（2026-12-09，PR #10 合併）
