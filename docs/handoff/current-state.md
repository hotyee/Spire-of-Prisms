# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-25（目前分支 `feat/spire-difficulty-calibration`）
- **main 最新合併**：`efb109d feat(spire): overhaul normal and elite encounters with pacing, commanders, and affixes (#156)`
- **CONFIG_HASH**：`b8f18716`
- **L2 單元測試檔**：78 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#156 spire、#155 bot、#154 spire、#153 spire、#152 render、#151 spire
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔・斷光紀），Track B。單一 Spire 2.0 運行態，6 大活躍流派：`tinker` / `ember_mortar`（紅）/ `volt_conductor`（黃）/ `prism_lens`（藍）/ `prism_weaver` / `sculptor`。
- **權威設計總表**：[`docs/design/spire-2-pillars.md`](../design/spire-2-pillars.md)；本批插單 Spec：[`docs/specs/spire-difficulty-and-pacing-calibration.md`](../specs/spire-difficulty-and-pacing-calibration.md)。
- **已合併 PR #148（`0965d3a`）**：徹底清除 Spire 退役地形系統、重製 `S2R-B02` 為石板強化（L1–L5 CI 全綠）。
- **已合併 PR #149（`12a8407`）**：Spire 中繼點發放節奏改為 **`2 / 1 / 1`**（總計 4 顆，零其他來源）。
- **已合併 PR #150（`8bdb68d`）**：#2 方案 A（連續 7 層/章）與 Spire 2.0 凍結／`RL-18`／過時文案清理。
- **已合併 PR #151（`be9b94d`）**：#3 PR-A 七色軟剋制深化、`CHANTER`／`PRISM_SHELL`、2 詞綴、3 軍團、坡度校準（`68%` / 色差 `4.32%`），並補齊 PR #149 核准黃金截圖與刻紋師 E2E。
- **已合併 PR #152（`3f54b06`）**：#3 PR-B 打包 `CHANTER`／`PRISM_SHELL` 立繪進 `enemies-atlas.webp`，並補齊 PixiJS／Canvas2D 四種專屬狀態視覺疊加層（L1/L2/L5 CI 全綠）。
- **已合併 PR #153（`8664e04`）**：#1 Spire 2.0 Ascension 1–10 全面重做（A0 `68%` / A5 `64%` / A10 `35%`，L1–L5 CI 全綠）。
- **已合併 PR #154（`e8321b8`）**：第一步・極簡 4 節點星盤瘦身（`combat`/`elite`/`shop`/`boss`，停用黑市手牌服務，遷移 `A3`/`S2R-B01`/`S2R-C06`/`S2R-C10`，L1–L5 CI 全綠；舊 Bot A0 `83%` / A5 `70%` / A10 `56%`）。
- **已合併 PR #155（`af02df2`）**：第二步・強 Bot v2 ＋ 6 流派×Ascension 並行矩陣（零 `src/` 改動，CI 全綠；A0 `97.5%` / A5 `84.2%` / A10 `72.5%`）。
- **已合併 PR #156（`efb109d`）**：第三步-A・普通與菁英關結構重構（5 陣型差異化、單／雙指揮官＋3 怪種聯動小隊、修復 `rally`/`rich`、新增 `synchronized`/`heavy_leak`、Act 1 F3 提前解鎖剋制怪與 Act 2–3 三怪種普通軍團；L1–L4 CI 全綠；A0 `93.3%` / A5 `85.8%` / A10 `69.2%`，`A10 NBoss% 24.5%→34.9%`）。
- **本分支（`feat/spire-difficulty-calibration`，待 Gate 4 完整 QA）**：
  - **資料化與 `CONFIG_HASH` 補強**：抽池（`spire2PoolLevels`）、波次縮放（`waveScaling`）、經濟（`spire2Economy`）與 Ascension 數值（`ascensionTuning`）全數移入 [`src/data/spire.json`](../../src/data/spire.json)（Zod 驗證），並將 `SPIRE_DATA` 與 `SPIRE_ENCOUNTERS` 納入 `CONFIG_HASH`。
  - **零噁心難度校準**：抽池收緊為 `[62,34,4] / [24,56,20] / [4,42,44,10]`；波次曲線 `baseHp 108`、`hpExp 1.262`、`actHpMult [1.0, 1.18, 1.48]`、`eliteHpMult 1.66`、`bossHpMult 10.6`；收斂無傷／過關／獎勵金與中高階非 Boss 擊殺金；強化 A1 `1.16`／A6 `1.12`／A8 Boss 甲 `+20`／A9 過關金 `0.85`／A10 `1.22`；橫向微調 `volt_conductor`（`0.15`）、`ember_mortar`（`0.24`）、`prism_lens`（`0.30`）、`sculptor`（`0.94`）。
  - **三階段收斂實證（Bot v2 `N=20/cell`, `seed=42`）**：PR #155 `97.5% / 84.2% / 72.5%` → PR #156 `93.3% / 85.8% / 69.2%` → 本分支 **`71.7% / 60.8% / 29.2%`**（A0 全流派 `55%–85%`、A5 `50%–80%`、A10 `15%–40%`、`A10 A2% 65%–85%`、`A10 NBoss% 32.7%`）。

## 下一步唯一行動（Next Single Action）
- **審核並合併 `feat/spire-difficulty-calibration`（完整 QA＋人類 Gate 5 試玩 Act 1 F1–F4／黑市經濟／A10 張力）**，後續可視需要再做 `N=1,000` 平衡鎖定或獨立清理舊版事件死碼。

## 已知風險與基線
- **現行 `CONFIG_HASH`**：`b8f18716`（已納入 `spire.json` 與 `spire-encounters.json`；`test:balance` A0 `N=200`：`69%` / `avgHpOnWin 18.54` / `avgKills 472.9` / 色差 `11.65%` / `monkey 0%`；6 流派矩陣 `N=20/cell`：A0 `71.7%` / A5 `60.8%` / A10 `29.2%`）。
- **本分支驗證摘要**：L1 `verify:l1` ✅／L2 `78/78` 檔 `387/387` 通過 ✅／L3 A0 `69%`（色差 `11.65%`、`monkey 0%`）＋矩陣 18/18 格完成 ✅／L4 `bots` PASS ✅（`5/10`，0 軟鎖／0 崩潰）。
- **L5 黃金截圖**：CI 已啟用 `CHECK_VISUAL_SNAPSHOTS=1`，未經人類核准禁止 `--update-snapshots`。
- **中長期結構債**：`src/style.css`、`src/core/combat.ts`、`src/render/pixi-renderer.ts` 偏肥大；舊版事件死碼（`spire-events.ts`／`spire2-events.ts`／`spire-v2-events.json`）待後續獨立清理。
- **歷史債**：Spire M2–M4（PR #5–#7）未經 Gate 2 Spec 即合併。
