# Insert Spec: Spire 2.0 4-Node Map Streamlining

- **狀態**：人類核准（2026-12-25）
- **對應項目**：難度與節奏重構第一步（極簡 4 節點瘦身）
- **QA 風險分級**：**完整 QA**（觸及 `src/core/**`、`src/data/**`、`src/ui/**`、`src/core/save.ts` 存檔遷移與 `tests/**`）

## 目標
1. **極簡純粹 4 節點星盤**：退役 `shrine`（祭壇）、`event`（奇遇）與 `campfire`（營地），只保留 **`combat`（普通戰）／`elite`（菁英戰）／`boss`（章節首領）** 與唯一非戰鬥節點 **`shop`（稜鏡黑市）**，杜絕零風險白嫖與卡牌遺留操作。
2. **清除黑市手牌服務**：停用 `MARKET_COPY_CARD`、`MARKET_UPGRADE_CARD`、`MARKET_REMOVE_CARD` 指令與 UI，黑市回歸純貨架（遺物、空間石板、修復包）。
3. **無痛遷移連動規則與存檔**：將 `A3`、`S2R-B01`、`S2R-C06`、`S2R-C10` 改接稜鏡黑市，並於 `deserializeState` 自動將舊存檔的退役節點轉為 `shop` 且清除退役彈窗狀態。

## 範圍內
- `src/core/spire.ts`：`generateSpireActGraph` 改為純 4 節點（7 層配置：`F1` 全普通、`F2` 普/菁/普、`F3` 普/普/菁、`F4` 普/黑市/普、`F5` 菁/普/普、`F6` 菁/普/黑市、`F7` Boss）；`selectSpireNode` 移除 `campfire`/`shrine`/`event` 分支並接入 `S2R-C06` 進黑市送石板。
- `src/core/spire2-relics.ts`：新增 `getSpire2ShopHealAmount`、`isShopHealBlocked`、`getBlackMarketSlatePriceMult`（保留舊 helper 委派以相容既有呼叫）。
- `src/core/waves.ts`：黑市石板套用 `S2R-C10` 半價；Spire 2.0 黑市修復包套用 `+5`（A3+ `+3`）與 `S2R-B01` 禁療。
- `src/core/commands.ts`：停用 `MARKET_COPY_CARD`、`MARKET_UPGRADE_CARD`、`MARKET_REMOVE_CARD`。
- `src/core/save.ts`：舊存檔自動清除退役彈窗並將退役節點轉為 `shop`。
- `src/data/meta.json` & `src/data/spire-v2-relics.json`：更新 `A3`、`S2R-B01`、`S2R-C06`、`S2R-C10` 文案。
- `src/ui/run-modals.ts` & `src/ui/spire-map.ts`：移除黑市手牌服務列與退役彈窗 UI，黑市修復包動態顯示 `+5 / +3 / 禁用`。
- `tests/**`：更新 Bot 黑市決策與受影響單元／E2E 測試，新增 `tests/unit/spire-4node-map-streamline.test.ts`。

## 範圍外（明確不做）
- 本 PR 不加入「逆向行軍」或其他新戰鬥節點。
- 本 PR 不刪除 `spire-events.ts`、`spire2-events.ts`、`spire-v2-events.json`（保留至後續獨立清理 PR，控管 diff）。
- 本 PR 不調整怪物血量曲線、抽池階梯與黃金截圖基線。

## 驗收條件
1. （L1）`npm run verify:l1` 全綠。
2. （L2）30 種子 × 3 章 DAG 僅含 `combat`/`elite`/`shop`/`boss`；退役節點與手牌服務指令一律回傳 `false`；黑市修復 A0–A2 `+5` / A3+ `+3` / `S2R-B01` 禁用；`S2R-C06` 進黑市送石板；`S2R-C10` 黑市石板 +1 張且半價；舊存檔遷移通過 `assertInvariants`。
3. （L3／L4）`npm run test:balance`（A0）、A5/A10 探針與 `npm run test:bot` 零崩潰／零軟鎖。
4. （L5／CI）`tests/visual/spire-nodes-and-schools.spec.ts` 驗證地圖無祭壇/奇遇/營地且黑市無手牌服務列。

## 切片規劃
- 預估正式程式碼增刪：約 160 行（遠低於 600 行軟上限，單一 PR 完成）。

## 風險與回滾
- 是否變動 `configHash`：否（數值 JSON 僅改文案）。
- 存檔相容性：`deserializeState` 向後相容舊存檔（退役節點自動轉 `shop`、清除退役彈窗欄位）。
