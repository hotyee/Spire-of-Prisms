# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-26（目前分支 `balance/option-b-school-power-fantasy`）
- **main 最新合併**：`de7158e feat(ui,storage): enable Spire Endless button and Hall of Fame extreme records (PR-A2) (#174)`
- **CONFIG_HASH**：`811e6e64`
- **L2 單元測試檔**：78 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#174 ui,storage、#173 spire、#172 prism_weaver、#171 spire、#170 spire、#169 render,data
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
- **已合併 PR #164–#174（`a588d1a`～`de7158e`）**：§14.2 稽核修復、PR-Clean-1～3、取消 600 行軟上限、舊 `AW-*`／`RC-*`／`RL-*` 清理、P3.1＋P3.2、P0 紅／藍攻速對齊（`3c30e005`）、`C4` 非 Boss 節奏調校（`f3d21829`）、`ADR-003`＋`S2R-P05` 防刷＋選項 A Spec（`dcaeb237`）、**PR-A1** Spire 2.0 無盡模式核心（`4485b064`），以及 **PR-A2** 無盡入口＋通關殿堂極限紀錄（`de7158e`，visual 49/49）皆已合併至 `main`。
- **本分支（選項 B `balance/option-b-school-power-fantasy`，弱勢流派破格成型強化）**：
  - Spec：[`docs/specs/spire-school-power-fantasy-b.md`](../specs/spire-school-power-fantasy-b.md)（不削弱強勢流派 `ember_mortar`、`sculptor`、`prism_weaver`）。
  - `prism_lens`：`PRISM_LENS_BOUNCE_BONUS 0.30→0.45`（`S2R-L01 0.40→0.65`）、`MAX_BOUNCES 4→5`（`L02 6→7`）、`MAX_HITS_PER_ENEMY 3→4`（`L02 5→6`）、`S2R-L03` 終點脈衝 `0.45→0.65`。
  - `volt_conductor`：`VOLT_CONDUCTOR_PYLON_BONUS 0.15→0.28`（`S2R-V01 0.35→0.50`）、`MAX_PYLON_HOPS 3→4`（`V02 5→6`）。
  - `tinker`：`S2R-T01 +8%→+11%`、`S2R-T04 +12%→+18%`（攻速維持 `+18%`）、`applyTinkerActBonus` 跨章改贈 `+2` 免費重骰（開局維持 `+1`）。
  - 同步更新 `spire-v2-relics.json`、`spire.json`（`arc_pylon`）文案，以及 7 個單元測試檔共 8 處舊常數／倍率斷言。

## 下一步唯一行動（Next Single Action）
- **審閱並合併選項 B PR（完整 QA，觸及 `src/core/`、`src/data/`、`tests/unit/`）**；後續可針對 `prism_lens` A5（`15.0%`，`topDeathFloor: A3-F7:4`）評估是否追加單體 Boss 爆發或 Bot 轉鏡策略調優。

## 已知風險與基線
- **現行 `CONFIG_HASH`**：`811e6e64`（`main` `de7158e` 為 `4485b064`）。
- **本分支驗證摘要**：L1 ✅ ／ L2 `78/78` 檔 `359/359` ✅ ／ L4 `PASS`（`6/10` 勝、`0` crash/`0` softlocks）✅ ／ L3 六流派矩陣（`N=20/cell, seed=42`）A0 `54.2%`（`+1.7%`）、A5 `35.0%`（`+2.5%`）。
- **觀察項**：`volt_conductor` A5 `25.0%→35.0%`、`tinker` A0 `50.0%→55.0%` / A5 `20.0%→25.0%`、`prism_lens` A0 `40.0%→45.0%` / A5 `15.0%` 持平（4 場倒在 `A3-F7`）。
- **歷史債**：Spire M2–M4（PR #5–#7）未經 Gate 2 Spec 即合併。
