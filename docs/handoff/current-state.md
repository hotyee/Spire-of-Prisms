# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-26（目前分支 `feat/run-maze-report-export`）
- **main 最新合併**：`e76dcaf feat(spire): calibrate Spire 2.0 difficulty, pool, economy, and Ascension curve (#157)`
- **CONFIG_HASH**：`b8f18716`
- **L2 單元測試檔**：79 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#157 spire、#156 spire、#155 bot、#154 spire、#153 spire、#152 render
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔・斷光紀），Track B。單一 Spire 2.0 運行態，6 大活躍流派：`tinker` / `ember_mortar`（紅）/ `volt_conductor`（黃）/ `prism_lens`（藍）/ `prism_weaver` / `sculptor`。
- **權威設計總表**：[`docs/design/spire-2-pillars.md`](../design/spire-2-pillars.md)；本批插單 Spec：[`docs/specs/spire-run-maze-report-export.md`](../specs/spire-run-maze-report-export.md)。
- **已合併 PR #148（`0965d3a`）**：徹底清除 Spire 退役地形系統、重製 `S2R-B02` 為石板強化（L1–L5 CI 全綠）。
- **已合併 PR #149（`12a8407`）**：Spire 中繼點發放節奏改為 **`2 / 1 / 1`**（總計 4 顆，零其他來源）。
- **已合併 PR #150（`8bdb68d`）**：#2 方案 A（連續 7 層/章）與 Spire 2.0 凍結／`RL-18`／過時文案清理。
- **已合併 PR #151（`be9b94d`）**：#3 PR-A 七色軟剋制深化、`CHANTER`／`PRISM_SHELL`、2 詞綴、3 軍團、坡度校準（`68%` / 色差 `4.32%`），並補齊 PR #149 核准黃金截圖與刻紋師 E2E。
- **已合併 PR #152（`3f54b06`）**：#3 PR-B 打包 `CHANTER`／`PRISM_SHELL` 立繪進 `enemies-atlas.webp`，並補齊 PixiJS／Canvas2D 四種專屬狀態視覺疊加層（L1/L2/L5 CI 全綠）。
- **已合併 PR #153（`8664e04`）**：#1 Spire 2.0 Ascension 1–10 全面重做（A0 `68%` / A5 `64%` / A10 `35%`，L1–L5 CI 全綠）。
- **已合併 PR #154（`e8321b8`）**：第一步・極簡 4 節點星盤瘦身（`combat`/`elite`/`shop`/`boss`，停用黑市手牌服務，遷移 `A3`/`S2R-B01`/`S2R-C06`/`S2R-C10`，L1–L5 CI 全綠；舊 Bot A0 `83%` / A5 `70%` / A10 `56%`）。
- **已合併 PR #155（`af02df2`）**：第二步・強 Bot v2 ＋ 6 流派×Ascension 並行矩陣（零 `src/` 改動，CI 全綠；A0 `97.5%` / A5 `84.2%` / A10 `72.5%`）。
- **已合併 PR #156（`efb109d`）**：第三步-A・普通與菁英關結構重構（5 陣型差異化、單／雙指揮官＋3 怪種聯動小隊、修復 `rally`/`rich`、新增 `synchronized`/`heavy_leak`、Act 1 F3 提前解鎖剋制怪與 Act 2–3 三怪種普通軍團；L1–L4 CI 全綠；A0 `93.3%` / A5 `85.8%` / A10 `69.2%`，`A10 NBoss% 24.5%→34.9%`）。
- **已合併 PR #157（`e76dcaf`）**：第三步-B・Spire 2.0 難度／抽池／經濟／Ascension 資料化校準與 `CONFIG_HASH` 補強（CI 全綠；`CONFIG_HASH b8f18716`；`test:balance` A0 `69%` / 色差 `11.65%`；矩陣 A0 `71.7%` / A5 `60.8%` / A10 `29.2%`）。
- **本分支（`feat/run-maze-report-export`，待 Gate 4 完整 QA）**：
  - 新增純核心 [`src/core/run-report.ts`](../../src/core/run-report.ts)（`formatSpireRunReport`），決定性匯出總覽、遺物、防禦塔輸出排行、中繼點／機關／石板、ASCII 六角迷宮圖與 `[BOARD_JSON]` 精簡快照。
  - [`src/platform/storage.ts`](../../src/platform/storage.ts) 通關殿堂新增選填 `schoolId?`／`reportText?`（100% 相容舊存檔），並修正殿堂頭像／名稱優先讀取 `schoolId`。
  - [`src/ui/screens.ts`](../../src/ui/screens.ts) 與 [`src/main.ts`](../../src/main.ts) 在 **結算畫面**、**通關殿堂** 與 **局內設定彈窗**（僅 `screen === 'playing'`）新增一鍵複製戰報按鈕；不變動 `src/data/*.json` 與主畫面／HUD DOM。

## 下一步唯一行動（Next Single Action）
- **審核並合併 `feat/run-maze-report-export`（完整 QA）**，合併後讓玩家一鍵複製 A10 熔核通關迷宮戰報，再針對實盤決定 **Act 2–3 血量台階／跨章移速／炎心爐／白光／高階跳升** 的精準調校。

## 已知風險與基線
- **現行 `CONFIG_HASH`**：`b8f18716`（本分支未更動任何 `src/data/*.json`）。
- **本分支驗證摘要**：L1 `verify:l1` ✅／L2 `79/79` 檔 `389/389` 通過 ✅。
- **L5 黃金截圖**：CI 已啟用 `CHECK_VISUAL_SNAPSHOTS=1`，未經人類核准禁止 `--update-snapshots`（本分支僅修改彈窗內按鈕，不影響主棋盤與 HUD 截圖）。
- **中長期結構債**：`src/style.css`、`src/core/combat.ts`、`src/render/pixi-renderer.ts` 偏肥大；舊版事件死碼（`spire-events.ts`／`spire2-events.ts`／`spire-v2-events.json`）待後續獨立清理。
- **歷史債**：Spire M2–M4（PR #5–#7）未經 Gate 2 Spec 即合併。
