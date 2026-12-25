# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-25（目前分支 `feat/enemy-color-counters-pr-b`）
- **main 最新合併**：`be9b94d feat(spire): deepen 7-color enemy counters, add CHANTER & PRISM_SHELL, and calibrate L3 curve (PR-A) (#151)`
- **CONFIG_HASH**：`558d12fb`
- **L2 單元測試檔**：73 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#151 spire、#150 spire、#149 spire、#148 spire、#147 bots、#146 ui,render
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔・斷光紀），Track B。單一 Spire 2.0 運行態，6 大活躍流派：`tinker` / `ember_mortar`（紅）/ `volt_conductor`（黃）/ `prism_lens`（藍）/ `prism_weaver` / `sculptor`。
- **權威設計總表**：[`docs/design/spire-2-pillars.md`](../design/spire-2-pillars.md)；本批插單 Spec：[`docs/specs/spire-enemy-color-counters.md`](../specs/spire-enemy-color-counters.md)。
- **已合併 PR #148（`0965d3a`）**：徹底清除 Spire 退役地形系統、重製 `S2R-B02` 為石板強化（L1–L5 CI 全綠）。
- **已合併 PR #149（`12a8407`）**：Spire 中繼點發放節奏改為 **`2 / 1 / 1`**（總計 4 顆，零其他來源）。
- **已合併 PR #150（`8bdb68d`）**：#2 方案 A（連續 7 層/章）與 Spire 2.0 凍結／`RL-18`／過時文案清理。
- **已合併 PR #151（`be9b94d`）**：#3 PR-A 七色軟剋制深化、`CHANTER`／`PRISM_SHELL`、2 詞綴、3 軍團、坡度校準（`68%` / 色差 `4.32%`），並補齊 PR #149 核准黃金截圖與刻紋師 E2E。
- **本分支（`feat/enemy-color-counters-pr-b`，#3 PR-B，待輕量 QA）**：
  - 生成並打包同風格 2.5D 立繪 `CHANTER` `(256, 384)` 與 `PRISM_SHELL` `(384, 384)` 至 `src/assets/enemies-atlas.webp`，恢復 `ENEMY_SPRITE_FRAMES` 完整 25 怪型別。
  - 在 PixiJS v8 與 Canvas2D 雙渲染器補齊 4 種條件疊加層（`CHANTER` 詠唱蓄力環＋進度弧、`PRISM_SHELL` 六角稜鏡環／易傷碎裂橙環、硬化護甲菱點、易傷穿盾框），零改動 `src/core/`／`src/data/`，不影響既有 9 張黃金截圖。

## 下一步唯一行動（Next Single Action）
- **審核並合併 `#3 PR-B`（輕量 QA）**；合併後推進 **#1（重做 Ascension 1–10 對齊 Spire 2.0）**。

## 已知風險與基線
- **現行 `CONFIG_HASH`**：`558d12fb`（本分支未改 `src/core/`／`src/data/`；A0 勝率 `68%`、三色極差 `4.32%`）。
- **本分支驗證摘要**：L1 `verify:l1` ✅／L2 `test:unit` `73/73` 檔 `355/355` 綠燈 ✅／L5 由 CI `visual` job 驗證 49 項 Playwright＋9 張黃金截圖。
- **L5 黃金截圖**：CI 已啟用 `CHECK_VISUAL_SNAPSHOTS=1`，未經人類核准禁止 `--update-snapshots`。
- **中長期結構債**：`src/style.css`、`src/core/combat.ts`、`src/render/pixi-renderer.ts` 偏肥大。
- **歷史債**：Spire M2–M4（PR #5–#7）未經 Gate 2 Spec 即合併。
