# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-24（目前分支 `feat/spatial-slates-pr3`）
- **main 最新合併**：`d20f718 feat(ui,render): spatial slate clarity, MOVE_SLATE free relocation UX, and Plan B Sculptor UI (PR-2) (#146)`
- **CONFIG_HASH**：`9be4898d`
- **L2 單元測試檔**：71 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#146 ui,render、#145 spire、#143 spire、#142 spire、#141 combat、#139 spire
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔・斷光紀），Track B。單一 Spire 2.0 運行態，6 大活躍流派：`tinker` / `ember_mortar`（紅）/ `volt_conductor`（黃）/ `prism_lens`（藍）/ `prism_weaver` / `sculptor`。
- **權威設計總表**：[`docs/design/spire-2-pillars.md`](../design/spire-2-pillars.md)；本批插單 Spec：[`docs/specs/spatial-slates-and-sculptor-b.md`](../specs/spatial-slates-and-sculptor-b.md)。
- **已合併 PR-1（`#145`，`main 611bc55`）**：11 張零直傷空間石板、拔除隨機地形卡與隱藏跨地形反應（保留經典 `!state.spire` `lava` DoT）、乾淨擴張、方案 B 刻紋師核心與位移防軟鎖。
- **已合併 PR-2（`#146`，`main d20f718`）**：UI 與雙渲染辨識度、`MOVE_SLATE` 免費搬移互動（桌面＋手機）、移除舊刻紋師無塔／免費牆／地貌爐心 UI（L5 `visual` CI 通過）。
- **本分支（`feat/spatial-slates-pr3`，待 Gate 4 輕量 QA）**：
  - **零修改 `src/**`**（僅 `tests/**` 與 `docs/**`）。
  - 智慧空間石板 Bot（`tests/bots/strategies/base.ts`、`heuristic-driver.ts`）：`slate_bend` 只放轉角、`slate_repulse` 優先回推覆蓋區、`slate_vortex` 最大化 2 格路徑群聚、`slate_stasis`/`slate_alchemy` 優先火網覆蓋與中後段、`slate_solo` 嚴格孤島塔、`slate_purity` 嚴格純單色塔、等待建塔後再鋪祭壇石板。
  - 方案 B 刻紋師 Bot（`tests/bots/strategies/sculptor.ts`）：`S2R-S03` 優先補齊未擁有的石板種類，並每層最多免費執行 3 次 `MOVE_SLATE` 救援偏離路徑／失效祭壇石板。
  - 新增單元測試 `tests/unit/spatial-slates-bot-pr3.test.ts`（3/3 通過）。

## 下一步唯一行動（Next Single Action）
- **審核並合併 PR-3（輕量 QA）後進行真人試玩（Gate 5）**：重點體驗 11 張空間石板空間感與方案 B 刻紋師免費搬移手感；後續可觀察 `ember_mortar`（`88.5%`）與 `prism_weaver`（`86.0%`，非 Boss 死因 `28.57%`）是否需要單旋鈕微調。

## 已知風險與基線
- **現行 `CONFIG_HASH`**：`9be4898d`（PR-3 未改核心／資料；鎖定平衡前可再跑 `npm run test:balance:1000`）。
- **PR-3 驗證摘要（`npm run verify:smart`）**：L1 `typecheck+lint+build` ✅（19.6s）／L2 `356/356` ✅（17.9s）／L3 `N=200 strict` `win 71.5%`（較 PR-1 `64.5%` 提升 `+7.0%`）✅（86.5s）／L4 `bots` PASS ✅（42.5s）。
- **6 流派 A0 平衡矩陣（`N=200`, `seed=42`, `monkey=0`, `CONFIG_HASH 9be4898d`）**：
  - `ember_mortar`：**88.5%**（177/200，平均 `16.98` 石板／`3.92` 中繼點，非 Boss 死因 `4.35%`）
  - `prism_weaver`：**86.0%**（172/200，平均 `15.73` 石板／`3.73` 中繼點，非 Boss 死因 `28.57%`）
  - `volt_conductor`：**75.0%**（150/200，平均 `16.12` 石板／`3.74` 中繼點，非 Boss 死因 `6.00%`）
  - `tinker`：**69.5%**（139/200，平均 `16.86` 石板／`3.62` 中繼點，非 Boss 死因 `8.20%`）
  - `sculptor`（方案 B）：**67.5%**（135/200，平均 **`23.32`** 石板／`3.77` 中繼點，非 Boss 死因 `18.46%`）
  - `prism_lens`：**57.5%**（115/200，平均 `14.62` 石板／`3.50` 中繼點，非 Boss 死因 `10.59%`）
- **L5 黃金截圖**：CI 已啟用 `CHECK_VISUAL_SNAPSHOTS=1`，未經人類核准禁止 `--update-snapshots`。
- **中長期結構債**：`src/style.css`、`src/core/combat.ts`、`src/render/pixi-renderer.ts` 偏肥大；`src/core/spire2-school-relics.ts` 仍留少量舊相容 stub。
- **歷史債**：Spire M2–M4（PR #5–#7）未經 Gate 2 Spec 即合併。
