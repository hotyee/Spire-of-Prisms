# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-25（目前分支 `feat/checkpoints-2-1-1`）
- **main 最新合併**：`0965d3a chore(spire): remove all retired terrain cards, fused terrain, stubs, and copy (#148)`
- **CONFIG_HASH**：`0e5770b5`
- **L2 單元測試檔**：71 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#148 spire、#147 bots、#146 ui,render、#145 spire、#143 spire、#142 spire
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔・斷光紀），Track B。單一 Spire 2.0 運行態，6 大活躍流派：`tinker` / `ember_mortar`（紅）/ `volt_conductor`（黃）/ `prism_lens`（藍）/ `prism_weaver` / `sculptor`。
- **權威設計總表**：[`docs/design/spire-2-pillars.md`](../design/spire-2-pillars.md)；本批插單 Spec：[`docs/specs/spatial-slates-and-sculptor-b.md`](../specs/spatial-slates-and-sculptor-b.md)。
- **已合併 Spatial Slates 系列**：PR-1（`#145` `611bc55`）、PR-2（`#146` `d20f718`）、PR-3（`#147` `11158da`）。
- **已合併 PR #148（`0965d3a`）**：徹底清除 Spire 退役地形系統、重製 `S2R-B02` 為石板強化（L1–L5 CI 全綠）。
- **本分支（`feat/checkpoints-2-1-1`，待 Gate 4 完整 QA）**：
  - 將 Spire 中繼點發放節奏由 `1 / 1 / 2` 改為 **`2 / 1 / 1`**（Act 1 開局 2、Act 2 擴張 +1、Act 3 擴張 +1，總計維持 4 顆，零其他來源）。
  - 同步更新 6 支相關單元測試預期值（`spire-m5b1-checkpoint-cap.test.ts`、`spire-checkpoint-audit-pr1.test.ts`、`spire-m3-terraforming-and-slates.test.ts`、`spire-m7c-sculptor.test.ts`、`spire-m7d1-wiring.test.ts`、`spatial-slates-pr1.test.ts`）。

## 下一步唯一行動（Next Single Action）
- **審核並合併 `feat/checkpoints-2-1-1` PR（完整 QA）**，確認 GitHub Actions CI 全綠後進行真人試玩（Gate 5）。

## 已知風險與基線
- **現行 `CONFIG_HASH`**：`0e5770b5`（本分支未改 `src/data/*.json`；鎖定平衡前可再跑 `npm run test:balance:1000`）。
- **本分支驗證摘要（`npm run verify:smart`）**：L1 `typecheck+lint+build` ✅（18.1s）／L2 `344/344` ✅（16.4s）／L3 `N=200 strict` `win 64.5%` ✅（89.9s）／L4 `bots` PASS ✅（37.2s）。
- **L5 黃金截圖**：CI 已啟用 `CHECK_VISUAL_SNAPSHOTS=1`，未經人類核准禁止 `--update-snapshots`。
- **中長期結構債**：`src/style.css`、`src/core/combat.ts`、`src/render/pixi-renderer.ts` 偏肥大。
- **歷史債**：Spire M2–M4（PR #5–#7）未經 Gate 2 Spec 即合併。
