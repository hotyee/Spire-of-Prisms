# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-25（目前分支 `feat/spire-4node-map-streamline`）
- **main 最新合併**：`8664e04 feat(spire): rework Ascension 1-10 for Spire 2.0 and remove hidden HP stacking (#153)`
- **CONFIG_HASH**：`5518e542`
- **L2 單元測試檔**：75 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#153 spire、#152 render、#151 spire、#150 spire、#149 spire、#148 spire
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔・斷光紀），Track B。單一 Spire 2.0 運行態，6 大活躍流派：`tinker` / `ember_mortar`（紅）/ `volt_conductor`（黃）/ `prism_lens`（藍）/ `prism_weaver` / `sculptor`。
- **權威設計總表**：[`docs/design/spire-2-pillars.md`](../design/spire-2-pillars.md)；本批插單 Spec：[`docs/specs/spire-4node-map-streamline.md`](../specs/spire-4node-map-streamline.md)。
- **已合併 PR #148（`0965d3a`）**：徹底清除 Spire 退役地形系統、重製 `S2R-B02` 為石板強化（L1–L5 CI 全綠）。
- **已合併 PR #149（`12a8407`）**：Spire 中繼點發放節奏改為 **`2 / 1 / 1`**（總計 4 顆，零其他來源）。
- **已合併 PR #150（`8bdb68d`）**：#2 方案 A（連續 7 層/章）與 Spire 2.0 凍結／`RL-18`／過時文案清理。
- **已合併 PR #151（`be9b94d`）**：#3 PR-A 七色軟剋制深化、`CHANTER`／`PRISM_SHELL`、2 詞綴、3 軍團、坡度校準（`68%` / 色差 `4.32%`），並補齊 PR #149 核准黃金截圖與刻紋師 E2E。
- **已合併 PR #152（`3f54b06`）**：#3 PR-B 打包 `CHANTER`／`PRISM_SHELL` 立繪進 `enemies-atlas.webp`，並補齊 PixiJS／Canvas2D 四種專屬狀態視覺疊加層（L1/L2/L5 CI 全綠）。
- **已合併 PR #153（`8664e04`）**：#1 Spire 2.0 Ascension 1–10 全面重做（A0 `68%` / A5 `64%` / A10 `35%`，L1–L5 CI 全綠）。
- **本分支（`feat/spire-4node-map-streamline`，待 Gate 4 完整 QA）**：
  - 退役 `shrine`／`event`／`campfire` 節點，僅留 **`combat`／`elite`／`shop`／`boss`**（稜鏡黑市成為唯一非戰鬥節點）。
  - 停用黑市手牌服務（`MARKET_COPY_CARD`／`UPGRADE`／`REMOVE`）並移除對應 UI。
  - 遷移 `A3`（黑市修復 `+5→+3`）、`S2R-B01`（禁黑市修復）、`S2R-C06`（進黑市送石板）、`S2R-C10`（黑市石板 +1 且半價）；舊存檔自動遷移。
  - **關鍵發現**：拿掉非戰鬥節點後，所有樓層改打戰鬥／菁英反而增加五選一抽塔與金幣／遺物收入，使勝率上升至 **A0 `83%` → A5 `70%` → A10 `56%`**（後續 Step 2/3 須升級強 Bot 並校準經濟與曲線）。

## 下一步唯一行動（Next Single Action）
- **審核並合併 `feat/spire-4node-map-streamline`（完整 QA）**，人類試玩 4 節點節奏後，再決定第二步（升級強 Bot ＋ 6 流派矩陣）與第三步（難度／經濟校準）。

## 已知風險與基線
- **現行 `CONFIG_HASH`**：`5518e542`（A0 `N=200` `83%` / 色差 `7.7%`；A5 `N=100` `70%`；A10 `N=100` `56%`）。
- **本分支驗證摘要**：L1 `verify:l1` ✅／L2 `75/75` 檔 `372/372` 通過 ✅／L3 A0 `83%`（A5 `70%`, A10 `56%`，`monkey 0%`）／L4 `bots` PASS ✅（`8/10`，0 軟鎖／0 崩潰）。
- **L5 黃金截圖**：CI 已啟用 `CHECK_VISUAL_SNAPSHOTS=1`，未經人類核准禁止 `--update-snapshots`。
- **中長期結構債**：`src/style.css`、`src/core/combat.ts`、`src/render/pixi-renderer.ts` 偏肥大；舊版事件死碼（`spire-events.ts`／`spire2-events.ts`／`spire-v2-events.json`）待後續獨立清理。
- **歷史債**：Spire M2–M4（PR #5–#7）未經 Gate 2 Spec 即合併。
