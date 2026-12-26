# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-26（目前分支 `chore/remove-legacy-hooks-and-pr-cap`）
- **main 最新合併**：`66d6ffa chore(spire): remove maps.json, unlockNodes, and legacy sim/bot mode (PR-Clean-3) (#167)`
- **CONFIG_HASH**：`76452424`
- **L2 單元測試檔**：76 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#167 spire、#166 spire、#165 spire、#164 spire、#163 spire、#162 spire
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
- **已合併 PR #162（`38d777e`）**：遺物擴充 PR-B・新增 12 件 Spire 2.0 遺物（總池 `42→54`、單局非 Boss 可用池 `25` 件，L1–L4 全綠；L3 `57%` / `maxRelic 77.45%` / L4 `7/10`）。
- **已合併 PR #163（`6ce19af`）**：乘區統一 M1＋M3（B2＋B3 單一加算桶、`S2R-C11` 移入 `relicBonus`、`white_prism` `0.70×`、`prism_weaver` 光環 `+12%/+6%`）。
- **已合併 PR #164–#167（`a588d1a`～`66d6ffa`）**：§14.2 機制稽核修復（`S2R-B02`/`C11`、`spire-v2-relics.json` 入 `CONFIG_HASH`）與 §14.1 PR-Clean-1～3 全數通過 CI 並合併至 `main`（`66d6ffa`，`CONFIG_HASH 11b05a4d`）。
- **本分支（`chore/remove-legacy-hooks-and-pr-cap`，徹底清除延後舊債＋取消 600 行 PR 軟上限，待 Gate 4 完整 QA）**：
  - `AGENTS.md` §3.6 取消 600 行 PR 軟上限。
  - 刪除 `src/data/awakenings.json`、`src/data/rule-cores.json`、`src/data/relics.json` 及對應 3 支純舊系統單元測試（`m2a-cores-and-relics`、`m320-awakening-expansion`、`m322-relic-synergy-expansion`）。
  - 修復並清空 `src/data/meta.json` `alchemist.startingRuleCoreId` 與 `geometer.startingRelicId`（原會意外授予舊 `RL-02`）及對應過時文案；更新 `src/data/schema.ts` 使 3 個舊欄位改為可選空預設並移出 `CONFIG_HASH`（新 **`CONFIG_HASH = 76452424`**）。
  - 清除 `src/core/`（`combat.ts`、`state.ts`、`waves.ts`、`build.ts`、`invariants.ts`、`run-report.ts`、`hex.ts`、`spire.ts`）、`src/ui/`、`src/render/`、`src/main.ts` 全部 `AW-*`／`RC-*`／`RL-*` 執行期 hooks 與 `spire2Mode: true` 殘留賦值（保留 `hasRelic` 供 `S2R-C12` 使用，並保留存檔可選欄位以維持舊存檔結構相容；`invariants.ts` 嚴格拒絕退役 `awakeningId`／非零 `masteryLevel`／非空 `overloadTowerId`）。
  - 移除 `tests/bots/`（`heuristic-driver.ts`、`run-bots.ts`）與 `tests/sim/`（`run-balance.ts`、`run-matrix.ts`）的 `BotGameMode` 與 `legacy` 模式分支，並同步受影響單元測試。

## 下一步唯一行動（Next Single Action）
- **待本分支 PR 的 GitHub Actions CI（含 L5 `visual`）全綠後，由人類開啟新上下文執行 `independent-qa` 審查（完整 QA），確認無誤後合併 `main`**。

## 已知風險與基線
- **現行 `CONFIG_HASH`**：`76452424`（已完全排除 `awakenings.json`／`rule-cores.json`／`relics.json` 及 `meta.json` 舊開局欄位）。
- **本分支驗證摘要**：L1 ✅（`tsc` + `eslint` + `vite build` + `verify-dist`）／L2 `76/76` 檔 `351/351` ✅／L3 A0 `N=200` **`47.5%`**（`avgHpOnWin 17.86`、`monkey 0%`、`maxRelic 65.38%`、`colorSpread 14.34%`）✅／L4 `PASS`（Fuzz 20 場 `7,000` 指令 `0` crash/`0` invariant violation；Heuristic `5/10` 勝、`0` softlocks）✅／L5 本機缺 Playwright Chromium（交由 CI）。
- **中長期結構債**：`src/core/types.ts`／`src/core/data.ts` 仍保留空的相容型別／匯出以維持舊存檔結構反序列化；`src/style.css`、`src/core/combat.ts`、`src/render/pixi-renderer.ts` 偏肥大。
- **歷史債**：Spire M2–M4（PR #5–#7）未經 Gate 2 Spec 即合併。
