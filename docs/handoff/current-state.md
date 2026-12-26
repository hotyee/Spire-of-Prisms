# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-26（目前分支 `fix/spire-audit-14-alignment`）
- **main 最新合併**：`6ce19af feat(spire): unify B2+B3 additive damage bucket and converge white_prism/aura (M1+M3) (#163)`
- **CONFIG_HASH**：`1746f624`
- **L2 單元測試檔**：83 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#163 spire、#162 spire、#161 spire、#160 ui、#157 spire、#156 spire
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
- **本分支（`fix/spire-audit-14-alignment`，§14.2 稽核修復與文案對齊，待 Gate 4 完整 QA）**：
  - 修復 `S2R-B02`（[`getLocalAltarSlateMult`](../../src/core/state.ts) 補乘 `1.4×`，涵蓋全部 6 種祭壇石板）。
  - 修復 `S2R-C11`（新增可選 `eclipseSpecimenGained` 計數欄位並改呼叫 `applyEclipseSpecimenOnKill`，確保 A0／A7+ 皆嚴格上限 `+6 maxHp`）。
  - 將 `spire-v2-relics.json`（`SPIRE2_RELICS_DATA`）納入 [`schema.ts`](../../src/data/schema.ts) 的 `CONFIG_HASH` 計算（新 hash **`1746f624`**）。
  - 對齊文案／註解（零數值膨脹）：`S2R-C01`/`C02`/`C07`/`L01`/`E01`/`V01`、`arc_pylon`、`slate_alchemy`、`S2R-T03`、`pulsedHexes`、`grantFlawlessWaveBonus`、`tinker` 免費重骰說明；並於 [`spire-audit-14-alignment.md`](../specs/spire-audit-14-alignment.md) 附上 §14.1 舊系統清理拆 PR 草案。

## 下一步唯一行動（Next Single Action）
- **開新對話執行 `independent-qa` 審查並合併 `fix/spire-audit-14-alignment`（完整 QA）**；同時請人類確認 §14.1 清理計畫（PR-Clean-1 事件死碼／PR-Clean-2 舊分支／PR-Clean-3 `maps.json`）要執行哪幾批。

## 已知風險與基線
- **現行 `CONFIG_HASH`**：`1746f624`（已納入 `spire-v2-relics.json`）。
- **本分支驗證摘要**：L1 ✅／L2 `83/83` 檔 `409/409` ✅／L3 A0 `N=200` strict **`47.5%`** ✅／L4 `PASS` ✅／L5 交由 CI。
- **L5 黃金截圖**：本分支未改動任何 UI 排版或渲染器程式碼；`tinker` 學派長敘述僅顯示於標題頁學派彈層，若影響截圖由 CI 判定，未經人類核准禁止 `--update-snapshots`。
- **中長期結構債**：`src/style.css`、`src/core/combat.ts`、`src/render/pixi-renderer.ts` 偏肥大；§14.1 舊版事件／資料死碼待人類核准後依 PR-Clean-1~3 清理。
- **歷史債**：Spire M2–M4（PR #5–#7）未經 Gate 2 Spec 即合併。
