# Insert Spec: Step 2 — Heuristic Bot v2 & 6-School Balance Matrix

- **狀態**：人類核准（2026-12-25）
- **對應項目**：難度與節奏重構第二步（升級測量尺，不動核心數值）
- **QA 風險分級**：**輕量 QA**（僅觸及 `tests/**`、`package.json` 與文件，零 `src/` 正式碼變動）

## 目標
1. **升級 Heuristic Bot 至熟練玩家水準**：補齊折光狀態鏈鑲嵌（`white_prism` / `orange_flare` / `purple_shatter` / `green_blight`）、集中殺戮區選位、付費重骰追合成、智慧遺物挑選、流派建築（炎心爐／導雷樁／古代稜鏡）智慧選點與備戰期免費搬移。
2. **建立 6 流派 × A0/A5/A10 平行平衡矩陣**：新增 `npm run test:balance:matrix` 一鍵輸出各流派勝率、漏怪、非 Boss 死亡率、平均路徑長與折光塔數，作為第三步精準調校的真實依據。

## 範圍內
- `tests/bots/strategies/base.ts`：`chooseBestSocketTarget`、`equipGemBagSmart`、`scoreSchoolFixtureHex`、`relocateSchoolFixtures`，並更新 `chooseBestTerraformCoord`。
- `tests/bots/strategies/*.ts`：6 大流派接入智慧鑲嵌與流派建築搬移。
- `tests/bots/heuristic-driver.ts`：殺戮區加權、付費重骰、折光導向鑲嵌、智慧遺物三選一。
- `tests/sim/run-matrix.ts` ＋ `package.json`：新增 `test:balance:matrix` 指令。
- `tests/unit/bot-upgrade-and-school-fixtures.test.ts`：驗證新 Bot 行為與 6 流派零崩潰／零軟鎖。

## 範圍外（明確不做）
- 本 PR **完全不修改** `src/core/**`、`src/data/**`、`src/ui/**` 或 `src/render/**`。
- 本 PR 不變更 `CONFIG_HASH`、既有測試斷言或黃金截圖基線。

## 驗收條件
1. （L1）`npm run verify:l1` 全綠。
2. （L2）`npm run test:unit`（含新增 `bot-upgrade-and-school-fixtures.test.ts`）全綠。
3. （L3／L4）`npm run test:balance`、`npm run test:bot`（0 崩潰／不變量違規／軟鎖）與 `npm run test:balance:matrix -- --runs=40 --seed=42 --ascensions=0,5,10` 完成並回報完整矩陣數據。

## 切片規劃
- 正式程式碼（`src/`）：`0` 行；單一 PR 完成。
