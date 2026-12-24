# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-24（目前分支 `feat/spatial-slates-pr1`）
- **main 最新合併**：`05f06dc fix(spire): block all extra checkpoint sources (market, campfire, events, drafts) (#143)`
- **CONFIG_HASH**：`9be4898d`
- **L2 單元測試檔**：70 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#143 spire、#142 spire、#141 combat、#139 spire、#138 render、#137 spire
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔・斷光紀），Track B。單一 Spire 2.0 運行態，6 大活躍流派：`tinker` / `ember_mortar`（紅）/ `volt_conductor`（黃）/ `prism_lens`（藍）/ `prism_weaver` / `sculptor`。
- **權威設計總表**：[`docs/design/spire-2-pillars.md`](../design/spire-2-pillars.md)；本批插單 Spec：[`docs/specs/spatial-slates-and-sculptor-b.md`](../specs/spatial-slates-and-sculptor-b.md)（取代已關閉 PR #144）。
- **本分支（`feat/spatial-slates-pr1`，待 Gate 4 完整 QA）**：
  - 拔除隨機地形卡抽選與 4 條跨地形隱藏反應，保留經典非 Spire 地圖 `lava` DoT；Act 2／3 擴張改為 100% 乾淨空地；修復 `ancient_prism` 清理底層地形與石板。
  - 上線 **11 張零直傷・純空間法則石板**（5 路徑：`repulse` / `vortex` / `stasis` / `bend` / `alchemy`；6 祭壇：`path_haste` / `sniper` / `solo` / `axis` / `purity` / `prism_amp`），全 6 流派共用、零雙模。
  - 加入位移防軟鎖機制：`slate_repulse`／`slate_vortex` 單怪位移上限（Boss 2 次、一般怪 3 次）、奇點排除原地重吸與折返 >4 格遠跳；`slate_stasis` 凍結軟異常並延長 `+2.0s`（上限 `6s`、CD `4s`），絕不凍結 `stun`/`freeze`。
  - **方案 B 萬象刻紋師（`sculptor`）**：可正常建寶石塔（進 `PLACE_5`）、開局 1 中繼點＋2 空間石板、每 2 層額外 3 選 1 石板、`MOVE_SLATE` 免費搬移、塔基傷 `×0.88`、路徑石板施加 `4s +35%` 空間失衡、祭壇石板 `×1.3`、翻新 `S2R-S01..S05`。
  - 嚴守 PR-1 邊界：**零修改 `src/ui/` 與 `src/render/`**。

## 下一步唯一行動（Next Single Action）
- **新對話對 PR-1 執行 Gate 4 完整 QA**，合併後依序推進：
  - **PR-2**：渲染與 UI（11 張空間石板圖示與懸停提示、`MOVE_SLATE` 免費搬移互動、清理舊刻紋師無塔／免費牆 UI）。
  - **PR-3**：智慧空間 Bot 策略與 6 流派 N=200/N=1,000 L3 平衡校準。

## 已知風險與基線
- **現行 `CONFIG_HASH`**：`9be4898d`
- **PR-1 驗證摘要**：L1 `typecheck+lint+build` ✅（18.1s）／L2 `353/353` ✅（17.1s）／L3 `N=200 strict` `win 64.5%` ✅（86.2s）／L4 `bots` PASS ✅（38.7s）。
- **L5 黃金截圖**：PR-1 未觸及 UI/渲染；CI 已啟用 `CHECK_VISUAL_SNAPSHOTS=1`，未經人類核准禁止 `--update-snapshots`。
- **中長期結構債**：`src/style.css`、`src/core/combat.ts`、`src/render/pixi-renderer.ts` 偏肥大；PR-2 需順手清理 `src/core/spire2-school-relics.ts` 遺留舊 stub。
- **歷史債**：Spire M2–M4（PR #5–#7）未經 Gate 2 Spec 即合併。
