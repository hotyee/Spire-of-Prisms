# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-25（目前分支 `feat/curve-step7-freeze-cleanup`）
- **main 最新合併**：`12a8407 feat(spire): change checkpoint grants to 2/1/1 across Acts 1-3 (#149)`
- **CONFIG_HASH**：`b335bced`
- **L2 單元測試檔**：72 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#149 spire、#148 spire、#147 bots、#146 ui,render、#145 spire、#143 spire
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔・斷光紀），Track B。單一 Spire 2.0 運行態，6 大活躍流派：`tinker` / `ember_mortar`（紅）/ `volt_conductor`（黃）/ `prism_lens`（藍）/ `prism_weaver` / `sculptor`。
- **權威設計總表**：[`docs/design/spire-2-pillars.md`](../design/spire-2-pillars.md)；本批插單 Spec：[`docs/specs/spatial-slates-and-sculptor-b.md`](../specs/spatial-slates-and-sculptor-b.md)。
- **已合併 PR #148（`0965d3a`）**：徹底清除 Spire 退役地形系統、重製 `S2R-B02` 為石板強化（L1–L5 CI 全綠）。
- **已合併 PR #149（`12a8407`）**：Spire 中繼點發放節奏改為 **`2 / 1 / 1`**（總計 4 顆，零其他來源）。
- **本分支（`feat/curve-step7-freeze-cleanup`，待 Gate 4 完整 QA）**：
  - **#2 方案 A**：[`buildSpireWaveDef`](../../src/core/spire.ts) 新增 `floorsPerAct` 參數（預設仍為 9 相容舊測試），Spire 2.0（7 層/章）改為連續 `globalFloor = 1..7 / 8..14 / 15..21`，消除跨章節跳 2 層斷層。
  - **凍結／`RL-18` 清理**：`RL-18` 凍結增傷與冰爆僅在 `!state.spire2Mode` 生效；`BOSS_PALEASTRAL` 破盾硬直改用 `stunRemaining`；黃晶停頓對 `PHASER` 推遲瞬移冷卻、對 `BOSS_PRISMDEVOURER` P3 拉長硬直免疫（`4.0s → 6.0s`）。
  - **文案對齊**：更新 `enemies.json`（`JUGGER` / `PHASER` / `UNSTOPPABLE` / `JAMMER` / `BOSS_PHASEWEAVER`）、`spire-encounters.json`、`spire.json`、`spire2-world.ts` 過時的凍結／碎甲石板／1.5x 真傷字眼。

## 下一步唯一行動（Next Single Action）
- **審核並合併 `feat/curve-step7-freeze-cleanup` PR（完整 QA）**；後續依序進行 **#3（怪物／詞綴與空間石板、七色狀態深化）** 與 **#1（重做 Ascension 1–10 對齊 Spire 2.0）**，並一併評估是否把方案 A 偏高的 `91%` A0 勝率重新拉回甜區。

## 已知風險與基線
- **現行 `CONFIG_HASH`**：`b335bced`（方案 A 修正後 A0 勝率由 `64.5%` 升至 **`91%`**，Act 2/3 非 Boss 0 死、`A3-F7` 由 45 敗降至 3 敗；待後續 #3/#1 討論是否拉高坡度）。
- **本分支驗證摘要（`npm run verify:smart`）**：L1 `typecheck+lint+build` ✅（19.3s）／L2 `348/348` ✅（18.1s）／L3 `N=200` `win 91%` ✅（76.5s，無 `--strict`）／L4 `bots` PASS ✅（32.7s）。
- **L5 黃金截圖**：CI 已啟用 `CHECK_VISUAL_SNAPSHOTS=1`，未經人類核准禁止 `--update-snapshots`。
- **中長期結構債**：`src/style.css`、`src/core/combat.ts`、`src/render/pixi-renderer.ts` 偏肥大。
- **歷史債**：Spire M2–M4（PR #5–#7）未經 Gate 2 Spec 即合併。
