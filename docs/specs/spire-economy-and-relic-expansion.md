# Spec: Spire 2.0 金幣收支平衡與遺物池擴充（PR-A / PR-B）

- **狀態**：已核准（Human Approved — 2026-12-26）
- **QA 風險分級**：**完整 QA**（觸及 `src/core/**`、`src/data/**` 與 `tests/**` 既有斷言）
- **拆分規劃**：
  - **PR-A（本 PR）**：`feat/spire-economy-rebalance` — 金幣來源瘦身、煉金石板 `+1G` 無上限、送錢遺物去重＋`S2R-C02`/`S2R-C07` 每層首次 Bug 修復、黑市價格對齊。
  - **PR-B（後續 PR）**：擴充 12 件 Spire 2.0 遺物（`S2R-C13..C20`、`S2R-E04..E05`、`S2R-V04..V05`），讓單局可用遺物池從 15–17 件擴充至 25 件。

---

## 1. 背景與問題定義

Seed `#548438`（A10、`prism_weaver`、21/21 層、317 格迷宮）實戰戰報與帳本分析顯示：
- **純基礎收入（零經濟牌）**：`2,598G`（殺怪 `1,357G`＋清波 `868G`＋無傷 `180G`＋金幣節點 `108G`＋跨 Act 擴張 `60G`＋開局 `25G`）。
- **滿配經濟收入**：`~5,000G`（疊加 2 塊無上限 `💰 煉金石板` 約 `+1,400G`，以及 6 件送錢遺物約 `+1,250G`）。
- **全商品買空天花板**：`~2,660G`（含 A4 `+20%`）。
- 結果：Spire 2.0 拔除舊版抽池升級／覺醒／破限等高價去處後，經濟嚴重溢流，玩家能買空 17/17 全遺物池仍剩 `1,521G`。

---

## 2. 核心設計定案（不可違反）

- **黑市不限購、重骰不遞增**（維持固定 `25G × priceMult`、每間黑市可自由買）。
- **暫不新增 S1 / S2 / S3 額外去處**（維持精簡黑市結構）。
- **`💰 煉金石板` 改為每殺 `+1G`、無每波上限**。
- **乘區天花板（`C01`、`P01`、白光全異常、炎心爐連鎖遞減）延後獨立討論**，不在本輪修改。

---

## 3. PR-A 範圍（金幣收支平衡＋遺物 Bug 修復）

### 3.1 資料層（`src/data/`）
- `src/data/enemies.json`：
  - 普怪 `1G`（`GRUNT/SWARM/CHARGER/PHASER/SPLITTER/BERSERKER`），`SPLITTER_MINI: 0`
  - 坦／高階 `2G`（`JUGGER/AEGIS/REGEN/HEALER/UNSTOPPABLE/JAMMER/CHANTER/PRISM_SHELL`）
  - 菁英 `HERALD: 4`
  - Boss：Act 1 `15`、Act 2 `25`、Act 3 `40`
- `src/data/spire.json`：
  - `slate_alchemy` 說明改為「於此格或鄰格被擊殺的敵人額外掉落 +1G（無每波上限）」
  - `spire2Economy`：`flawlessGold: 8`、`clearGoldBase: 10`、`clearGoldPerFloor: 1.0`、`clearGoldEliteBonus: 10`、`clearGoldBossBonus: 20`、`goldRewardBase: 22`、`goldRewardPerAct: 8`
- `src/data/economy.json`：`shopRelicPrice: 130 → 150`
- `src/data/spire-v2-relics.json`：更新 `S2R-C05`、`S2R-C09`、`S2R-C10`、`S2R-C11` 說明文字。

### 3.2 核心邏輯（`src/core/`）
- `src/core/types.ts`：`GameState` 新增可序列化每層計數 `extractsThisFloor?: number`、`nearGateRefundsThisFloor?: number`。
- `src/core/combat.ts`：
  - `slate_alchemy` 每殺加成 `4 → 1`（無每波上限）。
  - `S2R-C11` 移除擊殺菁英／Boss `+25G`（保留 `+18%` 傷害與 `+1 maxHp` 上限 21）。
- `src/core/spire2-relics.ts`：`getGoldenWeightInterest` `12 → 8`、`getFlawlessRelicExtraGold` `15 → 8`、`applyEclipseSpecimenOnKill` 移除 `+25G`。
- `src/core/spire.ts`：
  - `expandSpireBoardToAct` 移除跨 Act 暗給 `30G`。
  - `selectSpireNode` 進入戰鬥節點時重置 `extractsThisFloor = 0` 與 `nearGateRefundsThisFloor = 0`。
  - `handleSpireWaveClear` 改用 `getFlawlessRelicExtraGold(state)`。
- `src/core/waves.ts`：黑市空間石板基礎售價 `65/55 → 75/65`。
- `src/core/state.ts`：`getExtractTowerCost` 補上 `S2R-C07` 每層首次免費上限（`extractsThisFloor < 1`）。
- `src/core/build.ts`：
  - 修復 `S2R-C07` 拆牆免費無限觸發 Bug，改為 `demolishesThisFloor < 1`。
  - 修復 `S2R-C02` 近門退費無限觸發 Bug，改為 `nearGateRefundsThisFloor < 1`。
  - `extractTowerToGemBag` 遞增 `extractsThisFloor`。
- `src/core/terraform.ts`：
  - `S2R-C10` 鋪設石板退費 `12 → 6`。
  - 鋪設石板若符合 `S2R-C02` 近門範圍且 `nearGateRefundsThisFloor < 1`，退 `+15G` 並遞增計數。

---

## 4. PR-B 範圍（後續獨立 PR：擴充 12 件遺物）

- 新增 8 件共通遺物（`S2R-C13`～`S2R-C20`）：稜鏡調音叉、孤峰觀測鏡、灼痕催化劑、處決之楔、破盾共鳴器、鎖晶星盤、急行軍阻尼、鑄塔殘響。
- 補齊 2 學派專屬遺物（6 學派統一各 5 件）：
  - `ember_mortar`：`S2R-E04 餘燼引信`、`S2R-E05 灰燼震波`
  - `volt_conductor`：`S2R-V04 電離餘震`、`S2R-V05 雷網共振`

---

## 5. 驗收標準（PR-A）

1. `npm run verify:l1`、`npm run test:unit`、`npm run test:balance`、`npm run test:bot` 全數通過，不放寬任何門檻。
2. Seed `#548438`（A10）純基礎收入由 `2,598G` 收斂至 `~1,350G`。
3. 單元測試完整覆蓋 `S2R-C07`／`S2R-C02` 每層首次上限與跨層重置、`slate_alchemy` `+1G` 無上限、`S2R-C11` 零額外金幣、新黑市定價與存檔往返確定性。
