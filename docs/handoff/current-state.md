# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-26（目前分支 `balance/increase-normal-floor-difficulty`）
- **main 最新合併**：`7f8582d balance(spire): tune red/blue attackSpeed for color parity (P0) (#170)`
- **CONFIG_HASH**：`f3d21829`
- **L2 單元測試檔**：76 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#170 spire、#169 render,data、#168 spire、#167 spire、#166 spire、#165 spire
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
- **已合併 PR #164–#170（`a588d1a`～`7f8582d`）**：§14.2 機制稽核修復、PR-Clean-1～3、取消 600 行 PR 軟上限、全部舊 `AW-*`／`RC-*`／`RL-*` 執行期 hooks 與舊 JSON 清理、P3.1（`board-geometry.ts`）＋P3.2（移除死 `spire.json` `events`），以及 P0 紅／藍攻速對齊（`blue 1.00 / red 0.60`，`CONFIG_HASH 3c30e005`）皆已合併至 `main`。
- **本分支（PR #171 `balance/increase-normal-floor-difficulty`，非 Boss 關卡節奏與難度重校 `C4`）**：
  - **保留** `src/core/waves.ts:1436-1437` Boss 漏怪即死規則，且 Boss 本體與護衛血量／數量／間隔 100% 不變。
  - `src/data/spire-schema.ts`／`src/core/spire.ts` 新增 4 個可選非 Boss 旋鈕：`combatHpMult`、`nonBossActHpMult`、`nonBossCountBonus`、`nonBossIntervalMult`（最小出怪間隔保護 `0.22s`）；`src/data/spire.json` 設 **`1.35` / `[1.22, 1.18, 0.92]` / `[8, 7, 4]` / `0.72`**。
  - 設計原則：前移壓力至 **Act 1–2**、提高出怪密度製造驚險漏怪與撃殺爽感，略微緩和 Act 3 避免撞牆；不堆無聊血海或前期髒詞綴。
  - 單元測試 `tests/unit/spire-curve-and-status-cleanup.test.ts` 驗證 Boss／護衛完全不受影響、非 Boss 旋鈕正確套用且間隔 ≥ `0.22s`。

## 下一步唯一行動（Next Single Action）
- **審閱並合併 PR #171（`C4` 非 Boss 節奏調校，建議新對話完整 QA）**；合併後可另開小 PR 評估 `ember_mortar`（A5 `65%`）與 `prism_lens`（A5 `15%`）／紅塔密集波紅利（`colorWinRateSpreadPct 15.81%`）的流派平衡。

## 已知風險與基線
- **現行 `CONFIG_HASH`**：`f3d21829`（`main` `7f8582d` + PR #171 `C4` 非 Boss 節奏調校）。
- **本分支驗證摘要**：L1 ✅ ／ L2 `76/76` 檔 `352/352` ✅ ／ L3 `architect` A0 `N=200` **`47.0%`**（`avgHpOnWin 17.76`、`act2Reach 96.5%`、`act3Reach 78.0%`、`A1/A2/A3` 非 Boss 死 `5/20/49`、`Boss` 死 `32`、`maxNonBossDeath 16.98%`、`maxRelic 72.55%`、`avgKills 551`、`spread 15.81%`、`monkey 0%`）✅ ／ L4 `PASS`（`6/10` 勝、`0` crash/`0` softlocks）✅ ／ L5 交由 CI。
- **六流派矩陣（`N=20/cell, seed=42`）**：**A0 平均 `52.5%`**（`avgLeaksOnWin 0.3`、`NBoss 64.6%`：`tinker 50% / ember_mortar 65% / volt_conductor 55% / prism_lens 40% / prism_weaver 45% / sculptor 60%`）；**A5 平均 `32.5%`**（`avgLeaksOnWin 0.4`、`NBoss 70.1%`：`tinker 20% / ember_mortar 65% / volt_conductor 25% / prism_lens 15% / prism_weaver 30% / sculptor 40%`）。
- **後續關注點**：密集波次略微有利紅塔 AoE 與 `ember_mortar`（A5 仍 `65%`），`colorWinRateSpreadPct` 由 `13.07%` 升至 `15.81%`（超過 `--strict` 上限 `12%`），屬未來流派平衡議題；`winRatePct 47.0%` 已回到 `[45%, 60%]` 區間內。
- **歷史債**：Spire M2–M4（PR #5–#7）未經 Gate 2 Spec 即合併。
