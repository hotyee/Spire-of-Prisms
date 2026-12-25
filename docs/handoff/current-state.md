# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-25（目前分支 `feat/enemy-color-counters-pr-a`）
- **main 最新合併**：`8bdb68d feat(spire): fix cross-act floor stride (Plan A) and clean up freeze/RL-18 leftovers (#150)`
- **CONFIG_HASH**：`558d12fb`
- **L2 單元測試檔**：73 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#150 spire、#149 spire、#148 spire、#147 bots、#146 ui,render、#145 spire
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔・斷光紀），Track B。單一 Spire 2.0 運行態，6 大活躍流派：`tinker` / `ember_mortar`（紅）/ `volt_conductor`（黃）/ `prism_lens`（藍）/ `prism_weaver` / `sculptor`。
- **權威設計總表**：[`docs/design/spire-2-pillars.md`](../design/spire-2-pillars.md)；本批插單 Spec：[`docs/specs/spire-enemy-color-counters.md`](../specs/spire-enemy-color-counters.md)。
- **已合併 PR #148（`0965d3a`）**：徹底清除 Spire 退役地形系統、重製 `S2R-B02` 為石板強化（L1–L5 CI 全綠）。
- **已合併 PR #149（`12a8407`）**：Spire 中繼點發放節奏改為 **`2 / 1 / 1`**（總計 4 顆，零其他來源）。
- **已合併 PR #150（`8bdb68d`）**：#2 方案 A（修正 `buildSpireWaveDef` 改用 `floorsPerAct`，連續 7 層/章）與 Spire 2.0 凍結／`RL-18`／過時文案清理。
- **本分支（`feat/enemy-color-counters-pr-a`，#3 PR-A，待 Gate 4 完整 QA）**：
  - **既有怪深化**：紅晶燃燒 DoT 對護盾 `2×`、橙晶易傷無視護盾；藍晶緩速重置 `CHARGER`／`BERSERKER`／`kinetic_rush` 加速；`JUGGER` 每 5 次直傷 `+8` 甲（上限 `+40`），紫晶破甲清空並阻斷硬化。
  - **新增 2 怪**：`CHANTER`（星詠祭司，1.5s 詠唱上盾＋加速，黃晶停頓／位移打斷硬直 1s）、`PRISM_SHELL`（稜鏡殼偶，高甲 65＋單發 12% 軟上限，易傷放寬至 25%、綠毒穿透）。
  - **新增 2 詞綴 & 3 軍團**：`hardened_carapace`、`kinetic_rush`；`chanter_aegis`（Act 1 F3+）、`prism_carapace`／`astral_choir`（Act 2+），避開 Act 1 F0。
  - **L3 坡度校準**：保留連續 7 層/章，底數 `1.255` ＋ `actHpMult 1.0 / 1.15 / 1.42`，A0 勝率由 `91%` 回落至 **`68%`**（三色極差僅 **`4.32%`**）。

## 下一步唯一行動（Next Single Action）
- **審核並合併 `#3 PR-A`（完整 QA）**；合併後接續 **#3 PR-B（`CHANTER`／`PRISM_SHELL` 專有視覺與詠唱光環）**，再推進 **#1（重做 Ascension 1–10 對齊 Spire 2.0）**。

## 已知風險與基線
- **現行 `CONFIG_HASH`**：`558d12fb`（`N=200` A0 勝率 `68%`、三色極差 `4.32%`、`avgHpOnWin 16.57`、死亡 `A1-F7:19 / A2-F7:13 / A3-F2:2 / A3-F3:2 / A3-F5:1 / A3-F7:27`）。
- **本分支驗證摘要（`npm run verify:smart`）**：L1 `typecheck+lint+build` ✅（20.2s）／L2 `354/354` ✅（18.8s）／L3 `N=200` `win 68%`（`spread 4.32%`, `monkey 0%`）✅（89.7s）／L4 `bots` PASS ✅（33.3s）／L5 本機 VM 缺 Playwright Chromium（`visual` CI job 為權威）。
- **L5 黃金截圖**：CI 已啟用 `CHECK_VISUAL_SNAPSHOTS=1`，未經人類核准禁止 `--update-snapshots`。
- **中長期結構債**：`src/style.css`、`src/core/combat.ts`、`src/render/pixi-renderer.ts` 偏肥大。
- **歷史債**：Spire M2–M4（PR #5–#7）未經 Gate 2 Spec 即合併。
