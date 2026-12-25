# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-25（目前分支 `feat/bot-v2-and-school-matrix`）
- **main 最新合併**：`e8321b8 feat(spire): streamline map to 4 nodes (shop-only non-combat) and remove hand-card market services (#154)`
- **CONFIG_HASH**：`5518e542`
- **L2 單元測試檔**：76 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#154 spire、#153 spire、#152 render、#151 spire、#150 spire、#149 spire
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔・斷光紀），Track B。單一 Spire 2.0 運行態，6 大活躍流派：`tinker` / `ember_mortar`（紅）/ `volt_conductor`（黃）/ `prism_lens`（藍）/ `prism_weaver` / `sculptor`。
- **權威設計總表**：[`docs/design/spire-2-pillars.md`](../design/spire-2-pillars.md)；本批插單 Spec：[`docs/specs/spire-bot-v2-and-matrix.md`](../specs/spire-bot-v2-and-matrix.md)。
- **已合併 PR #148（`0965d3a`）**：徹底清除 Spire 退役地形系統、重製 `S2R-B02` 為石板強化（L1–L5 CI 全綠）。
- **已合併 PR #149（`12a8407`）**：Spire 中繼點發放節奏改為 **`2 / 1 / 1`**（總計 4 顆，零其他來源）。
- **已合併 PR #150（`8bdb68d`）**：#2 方案 A（連續 7 層/章）與 Spire 2.0 凍結／`RL-18`／過時文案清理。
- **已合併 PR #151（`be9b94d`）**：#3 PR-A 七色軟剋制深化、`CHANTER`／`PRISM_SHELL`、2 詞綴、3 軍團、坡度校準（`68%` / 色差 `4.32%`），並補齊 PR #149 核准黃金截圖與刻紋師 E2E。
- **已合併 PR #152（`3f54b06`）**：#3 PR-B 打包 `CHANTER`／`PRISM_SHELL` 立繪進 `enemies-atlas.webp`，並補齊 PixiJS／Canvas2D 四種專屬狀態視覺疊加層（L1/L2/L5 CI 全綠）。
- **已合併 PR #153（`8664e04`）**：#1 Spire 2.0 Ascension 1–10 全面重做（A0 `68%` / A5 `64%` / A10 `35%`，L1–L5 CI 全綠）。
- **已合併 PR #154（`e8321b8`）**：第一步・極簡 4 節點星盤瘦身（`combat`/`elite`/`shop`/`boss`，停用黑市手牌服務，遷移 `A3`/`S2R-B01`/`S2R-C06`/`S2R-C10`，L1–L5 CI 全綠；舊 Bot A0 `83%` / A5 `70%` / A10 `56%`）。
- **本分支（`feat/bot-v2-and-school-matrix`，零 `src/` 改動，待 Gate 4 輕量 QA）**：
  - 升級啟發式 Bot v2：`chooseBestSocketTarget`（`white_prism` > 缺折光 > `slate_purity` > 基底塔與路徑覆蓋）、`equipGemBagSmart`、`relocateSchoolFixtures`（先預評分再呼叫 A*）、`chooseBestTerraformCoord` 流派機關評分、`PLACE_5` 付費智慧重骰、擊殺帶選點、Spire 2.0 遺物評分。
  - 新增並行矩陣腳本 [`tests/sim/run-matrix.ts`](../../tests/sim/run-matrix.ts)（`npm run test:balance:matrix`，支援 `SIGINT`/`SIGTERM` 子行程清理）。
  - 新增單元與穩定性測試 [`tests/unit/bot-upgrade-and-school-fixtures.test.ts`](../../tests/unit/bot-upgrade-and-school-fixtures.test.ts)。
  - **6 流派 × A0 / A5 / A10 矩陣實測（`CONFIG_HASH 5518e542`, `N=20/cell`, `seed=42`）**：A0 平均 **`97.5%`**（`tinker/volt/lens 100%`, `ember/weaver/sculptor 95%`, `LkWin 0.0`）、A5 平均 **`84.2%`**（`65%–90%`）、A10 平均 **`72.5%`**（`tinker/volt 90%`, `ember/weaver 70%`, `sculptor 60%`, `prism_lens 55%`, `LkWin 0.0`）。量化證實目前難度（含 Act 1 與 A10）明顯偏低。

## 下一步唯一行動（Next Single Action）
- **審核並合併 `feat/bot-v2-and-school-matrix`（輕量 QA，零 `src/` 改動）**，隨即進入 **第三步**：起草無噁心機制的難度／經濟／抽池／Ascension 校準 Spec。

## 已知風險與基線
- **現行 `CONFIG_HASH`**：`5518e542`（Bot v2 `test:balance` A0 `N=200`：`96.5%` / `avgHpOnWin 18.32` / 色差 `4.39%` / `monkey 0%`；6 流派矩陣 `N=20/cell`：A0 `97.5%` / A5 `84.2%` / A10 `72.5%`）。
- **本分支驗證摘要**：L1 `verify:l1` ✅（零 `src/` diff）／L2 `76/76` 檔 `376/376` 通過 ✅／L3 A0 `96.5%`（`monkey 0%`）＋矩陣 18/18 格完成 ✅／L4 `bots` PASS ✅（`8/10`，0 軟鎖／0 崩潰）。
- **L5 黃金截圖**：CI 已啟用 `CHECK_VISUAL_SNAPSHOTS=1`，未經人類核准禁止 `--update-snapshots`。
- **中長期結構債**：`src/style.css`、`src/core/combat.ts`、`src/render/pixi-renderer.ts` 偏肥大；舊版事件死碼（`spire-events.ts`／`spire2-events.ts`／`spire-v2-events.json`）待後續獨立清理。
- **歷史債**：Spire M2–M4（PR #5–#7）未經 Gate 2 Spec 即合併。
