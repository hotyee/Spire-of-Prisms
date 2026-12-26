# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-26（目前分支 `feat/adr-003-p05-fix-and-endless-spec`）
- **main 最新合併**：`7de9ac4 balance(spire): front-load non-boss difficulty & wave density (C4) (#171)`
- **CONFIG_HASH**：`dcaeb237`
- **L2 單元測試檔**：76 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#171 spire、#170 spire、#169 render,data、#168 spire、#167 spire、#166 spire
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
- **已合併 PR #164–#171（`a588d1a`～`7de9ac4`）**：§14.2 機制稽核修復、PR-Clean-1～3、取消 600 行 PR 軟上限、全部舊 `AW-*`／`RC-*`／`RL-*` 執行期 hooks 與舊 JSON 清理、P3.1（`board-geometry.ts`）＋P3.2（移除死 `spire.json` `events`）、P0 紅／藍攻速對齊（`3c30e005`），以及 `C4` 非 Boss 節奏調校（`f3d21829`：A0 `47.0%`、六流派 A0 `52.5%` / A5 `32.5%`）皆已合併至 `main`。
- **本分支（`feat/adr-003-p05-fix-and-endless-spec`）**：
  - **修復 `S2R-P05`（萬華鏡碎晶）刷錢漏洞**：`equipElementSocketFromBag` 改為須**實際引入新色或改變折光型態**、且**每座塔每層限觸發 1 次**（全場每層上限 3 次）；同步對齊 `spire-v2-relics.json` 文案與 `spire-school-prism-weaver.test.ts` 防作弊測試。
  - **新增 [`docs/adr/003-power-fantasy-identity.md`](../adr/003-power-fantasy-identity.md)**：正式鎖定「路線一：擁抱破格構築爽遊」，停止用波次血量壓制長迷宮或追逐 `avgHpOnWin`。
  - **新增選項 A 的 Gate 2 Spec [`docs/specs/spire-endless-and-hof-records.md`](../specs/spire-endless-and-hof-records.md)**：Spire 2.0 無盡模式（接續 22+ 層）與通關殿堂極限紀錄（切 PR-A1 核心／PR-A2 存檔與 UI）。

## 下一步唯一行動（Next Single Action）
- **審閱並合併本 PR，核准 Spec `spire-endless-and-hof-records.md` 後立即進入 PR-A1（Spire 2.0 無盡模式核心）→ PR-A2（殿堂極限紀錄 UI）→ 選項 B（補強弱勢流派爽度）**。

## 已知風險與基線
- **現行 `CONFIG_HASH`**：`dcaeb237`（`main` `7de9ac4` + `spire-v2-relics.json` `S2R-P05` 文案對齊）。
- **本分支驗證摘要**：L1 ✅ ／ L2 `76/76` 檔 `352/352` ✅ ／ L4 `PASS`（`6/10` 勝、`0` crash/`0` softlocks）✅ ／ L3（PR #171 `C4` 基線未變動數值）交由 CI 複驗 ／ L5 交由 CI。
- **PR #171 基線（`f3d21829`）**：`architect` A0 `N=200` `47.0%`（`A1/A2/A3` 非 Boss 死 `5/20/49`、`avgKills 551`）；六流派矩陣 A0 `52.5%` / A5 `32.5%`；後續選項 B 將聚焦拉抬 `prism_lens`（A5 `15%`）／`volt_conductor`（A5 `25%`）等流派爽度。
- **歷史債**：Spire M2–M4（PR #5–#7）未經 Gate 2 Spec 即合併。
