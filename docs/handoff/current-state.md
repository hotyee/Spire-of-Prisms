# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-26（目前分支 `chore/clean-3-legacy-maps-meta`）
- **main 最新合併**：`6ce19af feat(spire): unify B2+B3 additive damage bucket and converge white_prism/aura (M1+M3) (#163)`
- **CONFIG_HASH**：`11b05a4d`
- **L2 單元測試檔**：79 個（`tests/unit/*.test.ts`）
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
- **已堆疊基底 PR #164（`fix/spire-audit-14-alignment`，CI 全綠待 Gate 4 完整 QA）**：§14.2 `S2R-B02`/`C11` 修復、`spire-v2-relics.json` 納入 `CONFIG_HASH`（`1746f624`）與文案對齊。
- **已堆疊基底 PR #165（`chore/clean-1-retired-events`，待 Gate 4 完整 QA）**：移除退役事件／營地／祭壇／黑市手牌死碼。
- **已堆疊基底 PR #166（`chore/clean-2-legacy-branches`，待 Gate 4 完整 QA）**：扁平化全部行為性 `spire2Mode` 分支，移除 `RL-18` 碎冰／舊覺醒圖鑑／`lava`／無盡按鈕。
- **本分支（`chore/clean-3-legacy-maps-meta`，§14.1 PR-Clean-3 移除 `maps.json`／`unlockNodes`／legacy mode，待 Gate 4 完整 QA）**：
  - 刪除 `src/data/maps.json`（53 KB）、`tests/sim/run-synergy.ts`、`package.json` `test:synergy`、`meta.json` `unlockNodes`（8 節點，保留 `lords` 與 `ascensions`）。
  - 移除 `schema.ts` 對 `maps.json`／`meta.unlockNodes` 的強制驗證與 `CONFIG_HASH` 雜湊項（保留 `DEFAULT_UNLOCK_NODE_IDS` 相容常數）；新 **`CONFIG_HASH = 11b05a4d`**。
  - 移除 `meta.ts`／`simulation.ts` 6 個退役 Observatory Codex 函式；`state.ts` 以 `DEFAULT_BLANK_MAP` 取代 `maps.json` lookup；`save.ts`／`invariants.ts`／`storage.ts`／`main.ts`／`run-modals.ts`／`screens.ts` 清除 `MAPS`／`MAPS_BY_ID` 依賴。
  - 退役 `run-balance.ts`／`run-bots.ts` `--mode=legacy` 與 4 支純 12 關卡測試（`m2b`、`m310`、`m321`、`m35c`），同步 5 支測試檔。

## 下一步唯一行動（Next Single Action）
- **由人類確認合併順序（PR #164 → #165 → #166 → PR-Clean-3）並於新對話逐 PR 執行 `independent-qa` 審查（完整 QA）**；堆疊 PR 需 retarget 或依序合併至 `main` 以觸發 GitHub Actions 完整 CI。

## 已知風險與基線
- **現行 `CONFIG_HASH`**：`11b05a4d`（已排除 `maps.json` 與 `meta.json` `unlockNodes`）。
- **本分支驗證摘要**：L1 ✅／L2 `79/79` 檔 `375/375` ✅／L3 A0 `N=200` strict **`47.5%`** ✅／L4 `PASS`（`5/10` 勝, `0` crashes/`0` softlocks）✅／L5 本機缺 Playwright Chromium（交由 CI）。
- **L5 黃金截圖**：僅移除不可能觸發的 `mapChoiceSection` 與 `newlyUnlockedMap` 舊徽章，Spire 2.0 畫面不變。
- **中長期結構債**：`awakenings.json`／`rule-cores.json`／`relics.json` 之 `combat.ts` 舊 hook 與 `tests/bots/heuristic-driver.ts` legacy 參數可於後續獨立 PR 進一步收斂；`src/style.css`、`src/core/combat.ts`、`src/render/pixi-renderer.ts` 偏肥大。
- **歷史債**：Spire M2–M4（PR #5–#7）未經 Gate 2 Spec 即合併。
