# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-26（目前分支 `feat/spire-economy-rebalance`）
- **main 最新合併**：`4f1819b feat(ui): add one-click run report and ASCII maze export (#160)`
- **CONFIG_HASH**：`79995b84`
- **L2 單元測試檔**：80 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#160 ui、#157 spire、#156 spire、#155 bot、#154 spire、#153 spire
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔・斷光紀），Track B。單一 Spire 2.0 運行態，6 大活躍流派：`tinker` / `ember_mortar`（紅）/ `volt_conductor`（黃）/ `prism_lens`（藍）/ `prism_weaver` / `sculptor`。
- **權威設計總表**：[`docs/design/spire-2-pillars.md`](../design/spire-2-pillars.md)；本批插單 Spec：[`docs/specs/spire-economy-and-relic-expansion.md`](../specs/spire-economy-and-relic-expansion.md)。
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
- **已合併 PR #160（`4f1819b`）**：戰報與迷宮圖一鍵匯出（結算／殿堂／局內設定），並更新受 Step 3A/3B 影響的 4 張核准 L5 黃金截圖基線（CI 5/5 全綠）。
- **本分支（`feat/spire-economy-rebalance`，經濟 PR-A，待 Gate 4 完整 QA）**：
  - 保留黑市不限購與固定重骰、不加 S1/S2/S3、不動乘區天花板。
  - 收斂金幣來源（[`enemies.json`](../../src/data/enemies.json)、[`spire.json`](../../src/data/spire.json)、移除跨 Act 暗給 `30G`）；`💰 煉金石板` 改為每殺 `+1G`（無上限）。
  - 送錢遺物去重＋修 Bug：`S2R-C11` 移除 `+25G`、`S2R-C05`/`C09` 改 `+8G`、`S2R-C10` 退 `+6G`；修復 `S2R-C07`（拆牆／拔晶）與 `S2R-C02`（近門退費）每層首次上限。
  - 黑市定價對齊：遺物 `130 → 150G`（A4+ `180G`）、空間石板 `65/55 → 75/65G`。
  - Seed `#548438`（A10）純基礎收入：`2,598G → 1,638G`（`-37%`）。

## 下一步唯一行動（Next Single Action）
- **審核並合併 PR-A（`feat/spire-economy-rebalance`，完整 QA）**，接著實作 **PR-B（擴充 12 件 Spire 2.0 遺物：`S2R-C13..C20`、`S2R-E04..E05`、`S2R-V04..V05`）**；乘區天花板（`C01`/`P01`/白光/炎心爐）留待後續獨立討論。

## 已知風險與基線
- **現行 `CONFIG_HASH`**：`79995b84`（由 `b8f18716` 變更）。
- **本分支驗證摘要**：L1 `verify:l1` ✅／L2 `80/80` 檔 `394/394` ✅／L3 A0 `N=200` `66%`（色差 `1.88%`、`monkey 0%`）✅／L4 `PASS`（Heuristic `4/10`、0 crashes／softlocks）✅。
- **6 流派 × Ascension 矩陣（`N=30/cell`，540 場）**：
  - **A0 平均 `65.6%`**：`ember 80.0%`、`tinker 70.0%`、`weaver 66.7%`、`volt 66.7%`、`lens 56.7%`、`sculptor 53.3%`
  - **A5 平均 `53.3%`**：`ember 76.7%`、`volt 63.3%`、`weaver 53.3%`、`tinker 46.7%`、`lens 40.0%`、`sculptor 40.0%`
  - **A10 平均 `24.4%`**：`ember 40.0%`、`weaver 36.7%`、`volt 33.3%`、`tinker 16.7%`、`lens 10.0%`、`sculptor 10.0%`
- **L5 黃金截圖**：PR #160 已刷新受 Step 3A/3B 影響的 4 張基線，CI 已啟用 `CHECK_VISUAL_SNAPSHOTS=1`，未經人類核准禁止 `--update-snapshots`。
- **中長期結構債**：`src/style.css`、`src/core/combat.ts`、`src/render/pixi-renderer.ts` 偏肥大；舊版事件死碼（`spire-events.ts`／`spire2-events.ts`／`spire-v2-events.json`）待後續獨立清理。
- **歷史債**：Spire M2–M4（PR #5–#7）未經 Gate 2 Spec 即合併。
