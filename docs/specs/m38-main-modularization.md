# 插單輕量 Spec：`M3.8 — src/main.ts 職責拆分重構`

- **狀態**：已核准（2026-12-15，人類 Gate 2 核准）
- **插入位置**：在 `M3.7` 之後、`M4 Beta` 之前；不延後原定里程碑
- **QA 風險分級**：**輕量 QA**（僅觸及 `src/main.ts` 與新增 `src/ui/*.ts`；零觸及 `src/core/**`、`src/data/**`、`src/platform/**` 與既有測試斷言）

## 1. 為什麼現在做
`src/main.ts` 歷經 M3.5–M3.7 後膨脹至 2,481 行，同時承擔 HUD 面板渲染、過圖商行／結算 Modal、兩段式觸控預覽、雙指縮放拖曳鏡頭與棋盤輸入事件。於 M4（多語系文案替換與 Steam / Web Demo 裁切）開工前先行依職責拆分，可大幅降低後續改動衝突與審查負擔。

## 2. 範圍
- **範圍內**：
  - 將 `src/main.ts` 內高內聚的 UI 渲染與輸入區塊逐步抽出至 `src/ui/` 獨立模組，以顯式 `deps` 介面注入依賴。
  - `src/main.ts` 瘦身至僅保留啟動參數、`PlatformAdapter` 初始化、單一 `GameState` 與 `dispatch()` 生命週期、標題／設定／星圖 Overlay 銜接、主 `RAF` 迴圈與 `window.__GAME_DRIVER__`（目標降至 ~850 行以下）。
  - 維持 100% 零行為變更、零 DOM ID／CSS class 異動、零黃金截圖基線異動。
- **範圍外（明確不做）**：
  - 不更動任何遊戲規則、數值（`src/data/*.json`）、存檔格式、渲染器（`canvas2d.ts` / `pixi-renderer.ts`）或 `src/style.css`。
  - 不順手引入 i18n 或新玩法功能。

## 3. 規則與數值
- 無規則變更、無數值異動。

## 4. 驗收條件
- [ ] （L1）`npm run verify:l1`（型別、ESLint、單檔建置與 `verify-dist`）零警告通過
- [ ] （L2）`npm run test:unit` 既有 88/88 全數通過（無修改既有斷言）
- [ ] （L5）`npm run test:visual` 既有 25/25 全數零差異通過（PC `1280×720` + Steam Deck `1280×800` + 手機直橫向 `390×844` / `844×390`，嚴禁更新任何 Golden Baseline）
- [ ] （CI）路徑過濾確認自動跳過 `sim`（L3/L4），僅執行 `verify` + `visual`，且每個子 PR 正式程式碼增刪量 ≤ 600 行
- [ ] （Gate 5 人類試玩重點）：① 桌面／手機點擊與雙指縮放拖曳手感一致；② 塔檢視器與過圖商行選購流程正常；③ 暫停／加速／重開無異常

## 5. 切片規劃（每子 PR 正式程式碼增刪 ≤ 600 行）
- **M3.8-A**（`refactor/m38a-run-modals`）：抽出 `src/ui/run-modals.ts`（過圖獎勵、跨圖稜鏡商行與勝敗結算 Modal，約 245 行 / ~530 churn）＋登記本 Spec 與 `milestone-tracker.md`
- **M3.8-B**（`refactor/m38b-inspector-panel`）：抽出 `src/ui/inspector-panel.ts`（寶石塔檢視器，約 235 行 / ~510 churn）
- **M3.8-C**（`refactor/m38c-action-panel`）：抽出 `src/ui/action-panel.ts`（模式橫幅＋五選一操作面板，約 247 行 / ~540 churn）
- **M3.8-D**（`refactor/m38d-touch-preview`）：抽出 `src/ui/touch-preview.ts`（兩段式觸控預覽解析與底部確認列，約 213 行 / ~470 churn）
- **M3.8-E**（`refactor/m38e-board-input`）：抽出 `src/ui/board-camera.ts` 與 `src/ui/board-input.ts`（鏡頭手勢與棋盤點擊事件，依 600 行上限必要時分 `-E1/-E2`）

## 6. 風險與回滾
- **是否變動 `configHash`**：否（維持 `88a9ace4`）
- **是否影響存檔相容性**：否
- **回滾方式**：各子 PR 獨立且零行為變更，單純 `git revert` 即完整恢復。
