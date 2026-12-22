# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-22（目前分支 `feat/prism-lens-bot-balance`）
- **main 最新合併**：`f082985 feat(render,ui): add prism_lens arrows, multi-bounce coverage preview & desktop/mobile rotate (#102)`
- **CONFIG_HASH**：`e1500c79`
- **L2 單元測試檔**：65 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#102 render,ui、#101 core,data、#100 spec、#99 balance、#98 sculptor,bots、#97 core,data
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔・斷光紀），Track B。單一 Spire 2.0 運行態，4 大活躍流派：`tinker` / `mirror` / `prism_weaver` / `sculptor`（`resonance` 已退役清除）。
- **權威設計總表**：[`docs/design/spire-2-pillars.md`](../design/spire-2-pillars.md)（PR #93 合併；舊版 `02-gdd.md`、`04-balance-and-tuning.md`、`spire-of-prisms-blueprint.md`、`spire-2-0-master-spec.md` 已標記封存）。
- **已合併至 `main`（`356b360`，PR #96）**：
  - **PR #79–#82**：《斷光紀》風格美術與文案統一、擴充至 9 位章節 Boss（每 Act 3 位，23 格圖集）。
  - **PR #83–#91**：純路徑中繼點改制（無上限／每 Act 固定 1 個／零詞綴／零殘留存根）、禁地貌覆蓋石牆、補齊 10 張雙態石板、融合地形與反應全量接線、Canvas2D／PixiJS 融合渲染。
  - **PR #93–#96**：建立 P1–P8 八大支柱總表（#93）、純原色零異常方案 A × 3 核心異常 Spec（#94）、純原色塔剝離異常＋四折光型態對齊（#95）、地貌／融合／石板／跨地形反應與 `S2R-C04` 收斂為 **純 3 狀態（劇毒疊層／緩速／易傷，無凍結／短定身）**（#96）。
- **本 PR（PR-C）**：
  - 修復 [`applySculptorHexStepDamage`](../../src/core/schools.ts) 繞過 `dealDamageToEnemy` 的 Bug（透過可選 `dealDmgFn` 回呼，避免循環匯入），讓 `sculptor` 地形擊殺完整計入 `totalKills`、擊殺金幣、`slate_alchemy` 與 `S2R-S02`。
  - 對齊 `MIRROR_OWNER_DAMAGE_MULT`（`0.88`）／`MIRROR_ECHO_DAMAGE_MULT`（`0.62`）與 `S2R-M01`（`62% → 80%`）。
  - 調高 `SCULPTOR_BOSS_BURN_PCT`（`3% → 5%`，`S2R-S04` `5% → 7%`）並微調 `gems.json`（紅 T1 `42 → 35`、黃 T1 `16 → 19`，保持紅＞藍＞黃單發、藍最長射程、黃最快攻速）。
  - 同步 `docs/design/spire-2-pillars.md` 與 `docs/handoff/current-state.md`（取代已關閉的舊 PR #92）。

## 下一步唯一行動（Next Single Action）
- **專題解開 `sculptor` 的 `A1-F7` 卡關（18/20）**：目前 `sculptor` 前 6 層可穩定全清、過 `A1-F7` 即 `100%` 通關（2/2）；合併 PR-C 後，專注調整 Act 1 `sculptor` 對王手段或跑 `N=200` 驗證 `tinker` / `mirror` / `prism_weaver` 的三色平衡（特別是 `yellow`）。

## 已知風險與基線
- **PR-C 四流派 A0 基線（`N=20, seed=42, --spire2`, `CONFIG_HASH: cb106267`）**：
  - `tinker`：**`65%` (13/20)** · `18.2F` · `red 86% / blue 75% / yellow 20%` · 死因 `A1-F7: 3, A2-F7: 1, A3-F7: 3`
  - `prism_weaver`：**`75%` (15/20)** · `20.75F` · `red 100% / blue 43% / yellow 89%` · 死因 `A3-F7: 5`
  - `mirror`：**`45%` (9/20)** · `19.05F` · `red 100% / blue 40% / yellow 27%` · 死因 `A3-F7: 9, A1-F7: 2`
  - `sculptor`：**`10%` (2/20)** · `7.5F` · `avgKills: 146.5`（修復前 `1.9`）· 死因 `A1-F7: 18`
- **PR-C 驗證狀態**：`verify:l1` ✅、L2 **`64/64` 檔 `310/310` 測試** ✅、L4 Fuzz `0` 崩潰／`0` 違規、Heuristic **`9/10` 勝 `0` 軟鎖** ✅。
- **人類試玩待驗**：融合地形視覺辨識度、10 張石板手感、純原色零異常＋3 核心異常（毒疊層／緩／易傷）戰鬥節奏。
- **L5 黃金截圖**：CI 已啟用 `CHECK_VISUAL_SNAPSHOTS=1`（9 張基線）；未經人類核准禁止 `--update-snapshots`。
- **歷史債**：Spire M2–M4（PR #5–#7）未經 Gate 2 Spec 即合併；`docs/handoff/milestone-tracker.md` 可於里程碑收尾時同步補登。
