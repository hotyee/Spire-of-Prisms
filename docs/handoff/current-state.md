# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-25（目前分支 `feat/spire-encounter-overhaul`）
- **main 最新合併**：`af02df2 test(bot): upgrade heuristic bot v2 and add 6-school ascension matrix (#155)`
- **CONFIG_HASH**：`5518e542`
- **L2 單元測試檔**：77 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#155 bot、#154 spire、#153 spire、#152 render、#151 spire、#150 spire
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔・斷光紀），Track B。單一 Spire 2.0 運行態，6 大活躍流派：`tinker` / `ember_mortar`（紅）/ `volt_conductor`（黃）/ `prism_lens`（藍）/ `prism_weaver` / `sculptor`。
- **權威設計總表**：[`docs/design/spire-2-pillars.md`](../design/spire-2-pillars.md)；本批插單 Spec：[`docs/specs/spire-encounter-overhaul.md`](../specs/spire-encounter-overhaul.md)。
- **已合併 PR #148（`0965d3a`）**：徹底清除 Spire 退役地形系統、重製 `S2R-B02` 為石板強化（L1–L5 CI 全綠）。
- **已合併 PR #149（`12a8407`）**：Spire 中繼點發放節奏改為 **`2 / 1 / 1`**（總計 4 顆，零其他來源）。
- **已合併 PR #150（`8bdb68d`）**：#2 方案 A（連續 7 層/章）與 Spire 2.0 凍結／`RL-18`／過時文案清理。
- **已合併 PR #151（`be9b94d`）**：#3 PR-A 七色軟剋制深化、`CHANTER`／`PRISM_SHELL`、2 詞綴、3 軍團、坡度校準（`68%` / 色差 `4.32%`），並補齊 PR #149 核准黃金截圖與刻紋師 E2E。
- **已合併 PR #152（`3f54b06`）**：#3 PR-B 打包 `CHANTER`／`PRISM_SHELL` 立繪進 `enemies-atlas.webp`，並補齊 PixiJS／Canvas2D 四種專屬狀態視覺疊加層（L1/L2/L5 CI 全綠）。
- **已合併 PR #153（`8664e04`）**：#1 Spire 2.0 Ascension 1–10 全面重做（A0 `68%` / A5 `64%` / A10 `35%`，L1–L5 CI 全綠）。
- **已合併 PR #154（`e8321b8`）**：第一步・極簡 4 節點星盤瘦身（`combat`/`elite`/`shop`/`boss`，停用黑市手牌服務，遷移 `A3`/`S2R-B01`/`S2R-C06`/`S2R-C10`，L1–L5 CI 全綠；舊 Bot A0 `83%` / A5 `70%` / A10 `56%`）。
- **已合併 PR #155（`af02df2`）**：第二步・強 Bot v2 ＋ 6 流派×Ascension 並行矩陣（零 `src/` 改動，CI 全綠；A0 `97.5%` / A5 `84.2%` / A10 `72.5%`）。
- **本分支（`feat/spire-encounter-overhaul`，待 Gate 4 完整 QA）**：
  - **陣型差異化**：拉開 `surge`（雙波急襲 `0.26–0.34s`）、`champion`（`2.4×` 先鋒）、`vanguard`（副怪 `0.8s` 同步進場）、`flank`（高速副怪 `0.32–0.48s` 合流）、`steady` 節奏，並提高普通／菁英基礎數量。
  - **菁英單／雙指揮官編制**：Act 1 菁英固定帶 `HERALD`（`2.1×`），Act 2 菁英帶 `HERALD`＋`CHANTER`，Act 3 菁英帶雙 `HERALD`；菁英小隊全升級為 3 怪種聯動編制。
  - **詞綴修復與新增**：修復 `rally` 普通戰空詞綴（每第 3 隻非 `SPLITTER_MINI` 死亡觸發）；`rich` 改為 `+20% 血 / +12 甲`；新增 `synchronized`（非 Boss 3 隻齊發）與 `heavy_leak`（非 Boss 漏怪 `+1 HP`）；Act 2–3 菁英固定 2 不同詞綴且必含至少 1 行為詞綴。
  - **軍團混編提前**：Act 1 F3 起解鎖 `aegis_swarm`/`regen_line`/`chanter_aegis`/`berserk_scout`，Act 2–3 普通池新增 4 組 3 怪種混編軍團。
  - **關鍵診斷**：非 Boss 壓迫感明確上升（**A10 `NBoss%` `24.5% → 34.9%`**、`tinker` A10 `90% → 65%`、`prism_lens` A0 `100% → 80%`），但因怪量變多推高擊殺金幣（`avgKills = 501.5`），A0 `test:balance` 反升至 `97.5%`、A5 平均 `85.8%`、A10 平均 `69.2%`——證實第三步-B 收緊抽池／經濟／血量坡度是必要的最後一塊拼圖。

## 下一步唯一行動（Next Single Action）
- **審核並合併 `feat/spire-encounter-overhaul`（完整 QA）**，隨即依據本批真實矩陣數據進入 **第三步-B**：校準抽池／經濟／血量曲線／Ascension 階梯（並視需要納入 6 流派橫向微調）。

## 已知風險與基線
- **現行 `CONFIG_HASH`**：`5518e542`（註：`CONFIG_HASH` 目前未納入 `spire-encounters.json`；第三步-A `test:balance` A0 `N=200`：`97.5%` / `avgHpOnWin 18.91` / `avgKills 501.5` / 色差 `4%` / `monkey 0%`；6 流派矩陣 `N=20/cell`：A0 `93.3%` / A5 `85.8%` / A10 `69.2%`）。
- **本分支驗證摘要**：L1 `verify:l1` ✅／L2 `77/77` 檔 `383/383` 通過 ✅／L3 A0 `97.5%`（`monkey 0%`）＋矩陣 18/18 格完成 ✅／L4 `bots` PASS ✅（`9/10`，0 軟鎖／0 崩潰）。
- **L5 黃金截圖**：CI 已啟用 `CHECK_VISUAL_SNAPSHOTS=1`，未經人類核准禁止 `--update-snapshots`。
- **中長期結構債**：`src/style.css`、`src/core/combat.ts`、`src/render/pixi-renderer.ts` 偏肥大；`CONFIG_HASH` 建議於第三步-B 納入 `spire-encounters.json`；舊版事件死碼（`spire-events.ts`／`spire2-events.ts`／`spire-v2-events.json`）待後續獨立清理。
- **歷史債**：Spire M2–M4（PR #5–#7）未經 Gate 2 Spec 即合併。
