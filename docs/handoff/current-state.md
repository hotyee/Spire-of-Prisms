# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-26（目前分支 `feat/spire-multiplier-m1-m3`）
- **main 最新合併**：`38d777e feat(spire): expand Spire 2.0 relic pool with 12 new relics (PR-B) (#162)`
- **CONFIG_HASH**：`79995b84`
- **L2 單元測試檔**：82 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#162 spire、#161 spire、#160 ui、#157 spire、#156 spire、#155 bot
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
- **本分支（`feat/spire-multiplier-m1-m3`，乘區統一 M1＋M3，待 Gate 4 完整 QA）**：
  - **M1 統一加算桶**：抽出 [`getTowerAdditiveDamageBonus`](../../src/core/state.ts)、[`getSchoolChassisDamageMult`](../../src/core/schools.ts)、[`getSchoolRelicDamageBonus`](../../src/core/schools.ts)、[`getTowerUnifiedBaseDamage`](../../src/core/schools.ts)，合併 B2（塔面板）＋ B3（遺物／光環）為單一加算桶 `raw × chassisMult × (1 + panel + relic)`；`S2R-C11` 移入 `dealDamageToEnemy` 加算 `relicBonus`。
  - **M3 白光與光環收斂**：`white_prism` 全 6 異常強度改為 **`0.70×`**；`prism_weaver` 鄰塔光環改為 `+12% 傷 / +6% 速`（`S2R-P01`：`+18% / +10%`，上限 3 鄰）。
  - **明確保留**：異常**共享計時器**不變動；M2（炎心爐／導雷樁）與 M4（`S2R-C01`）未動。
  - [`inspector-panel.ts`](../../src/ui/inspector-panel.ts) 改顯示 `getTowerUnifiedBaseDamage`；[`screens.ts`](../../src/ui/screens.ts)、[`spire2.ts`](../../src/core/spire2.ts)、[`spire-v2-relics.json`](../../src/data/spire-v2-relics.json) 同步文案。

## 下一步唯一行動（Next Single Action）
- **審核並合併 `feat/spire-multiplier-m1-m3`（完整 QA）**；合併後可由玩家實測最新經濟＋25 遺物池＋M1/M3 乘區手感，再評估是否需要微調 Act 2–3／高 A 難度或補做 M2／M4。

## 已知風險與基線
- **現行 `CONFIG_HASH`**：`79995b84`（`spire-v2-relics.json` 未納入 `CONFIG_HASH` 計算，故本分支與 PR #161/#162 相同）。
- **本分支驗證摘要**：L1 `verify:l1` ✅／L2 `82/82` 檔 `406/406` ✅／L3 A0 `N=200` **`47.5%`**（色差 `14.34%`、`monkey 0%`、**`maxRelicWinRate 65.38%`** @ `S2R-C13`、**`maxNonBossDeathShare 19.05%`** @ `A3-F6`）✅／L4 `PASS`（Heuristic `5/10`、0 crashes／softlocks）✅。
- **L5 黃金截圖**：本分支有修改 `src/ui/screens.ts` 折光師學派彈窗字樣與 `inspector-panel.ts` 呼叫（無遺物／無石板之 T1/T2 數值不變），CI 會自動執行 `visual`；未經人類核准禁止 `--update-snapshots`。
- **中長期結構債**：`src/style.css`、`src/core/combat.ts`、`src/render/pixi-renderer.ts` 偏肥大；舊版事件死碼（`spire-events.ts`／`spire2-events.ts`／`spire-v2-events.json`）待後續獨立清理。
- **歷史債**：Spire M2–M4（PR #5–#7）未經 Gate 2 Spec 即合併。
