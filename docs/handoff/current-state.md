# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-24（目前分支 `chore/remove-all-spire-terrain`）
- **main 最新合併**：`11158da feat(bots): smart spatial slate placement, Sculptor MOVE_SLATE rescue, and 6-school L3 baseline (PR-3) (#147)`
- **CONFIG_HASH**：`0e5770b5`
- **L2 單元測試檔**：71 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#147 bots、#146 ui,render、#145 spire、#143 spire、#142 spire、#141 combat
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔・斷光紀），Track B。單一 Spire 2.0 運行態，6 大活躍流派：`tinker` / `ember_mortar`（紅）/ `volt_conductor`（黃）/ `prism_lens`（藍）/ `prism_weaver` / `sculptor`。
- **權威設計總表**：[`docs/design/spire-2-pillars.md`](../design/spire-2-pillars.md)；本批插單 Spec：[`docs/specs/spatial-slates-and-sculptor-b.md`](../specs/spatial-slates-and-sculptor-b.md)。
- **已合併 Spatial Slates 系列**：PR-1（`#145` `611bc55`）、PR-2（`#146` `d20f718`）、PR-3（`#147` `11158da`）。
- **本分支（`chore/remove-all-spire-terrain`，待 Gate 4 完整 QA）**：
  - 徹底清除 Spire 所有已退役地形系統：移除 6 張地形卡（`plateau`/`vein`/`lava`/`mire`/`chasm`/`demolish_kit`；僅留 `ancient_prism`/`ember_crucible`/`arc_pylon` 3 座流派建築）、融合地形（`fusedTerrain` / `magma_core` / `stasis_bog` / `steam_vent`）、`terrainCoreLevel`、`UPGRADE_TERRAIN_CORE`、`PLACE_SCULPTOR_WALL`、`sculptorWallsRemaining`、`ExpansionLandmarkKind`/`spawnExpansionLandmarks`、`terrain` 獎勵類型、舊刻紋師地形 stub 與 Spire 介面/事件地形文案。
  - 重製 Boss 遺物 **`S2R-B02`（無盡日晷）**：改為「所有祭壇石板效果 +40%、路徑石板脈衝冷卻 -20%；敵速 +18%」（新增 `getSundialAltarSlateMult` / `getSundialSlateCooldownMult` 並接線至 `getAltarSlatePowerMult` / `getSpatialSlatePulseCooldownMult`）。
  - 存檔載入相容遷移（`src/core/save.ts`）：自動清除舊存檔的 `fusedTerrain`/`terrainCoreLevel`/`tempTerrainKeys`/`sculptorWallsRemaining`，並過濾手牌與待選卡中的退役地形卡。
  - 保留經典非尖塔地圖（`src/data/maps.json`、`TileKind`、`!state.spire` `lava` DoT 與基礎渲染）以維持舊版測試完整相容。
  - 同步清理全部 Bot 策略、受影響單元測試與 2 支 Playwright 視覺測試（`vertical-slice.spec.ts`、`spire-nodes-and-schools.spec.ts`）。

## 下一步唯一行動（Next Single Action）
- **審核並合併 `chore/remove-all-spire-terrain` PR（完整 QA）**，確認 GitHub Actions CI（含 L5 `visual`）全綠後，進入真人試玩（Gate 5）。

## 已知風險與基線
- **現行 `CONFIG_HASH`**：`0e5770b5`（因移除 `src/data/*.json` 退役地形與重製 `S2R-B02` 而更新；鎖定平衡前可再跑 `npm run test:balance:1000`）。
- **本分支驗證摘要（`npm run verify:smart`）**：L1 `typecheck+lint+build` ✅（19.8s）／L2 `344/344` ✅（17.4s）／L3 `N=200 strict` `win 69.5%` ✅（81.9s）／L4 `bots` PASS ✅（41.6s）／L5 本機因缺少 `chromium_headless_shell-1259` 未執行，交由 CI 權威驗證。
- **PR-3 6 流派 A0 參考基線（`N=200`, `CONFIG_HASH 9be4898d`）**：`ember_mortar` `88.5%`、`prism_weaver` `86.0%`、`volt_conductor` `75.0%`、`tinker` `69.5%`、`sculptor` `67.5%`、`prism_lens` `57.5%`。
- **L5 黃金截圖**：CI 已啟用 `CHECK_VISUAL_SNAPSHOTS=1`，未經人類核准禁止 `--update-snapshots`。
- **中長期結構債**：`src/style.css`、`src/core/combat.ts`、`src/render/pixi-renderer.ts` 偏肥大。
- **歷史債**：Spire M2–M4（PR #5–#7）未經 Gate 2 Spec 即合併。
