# Spec（插單）：選項 B — 補齊弱勢流派破格成型爽度（`prism_lens` / `volt_conductor` / `tinker`）

- **里程碑列**：`Spire M7.x`（路線一 — 選項 B）
- **狀態**：依人類指示「先 A 再 B」推進
- **QA 風險分級**：**完整 QA**（觸及 `src/core/`、`src/data/`、`tests/unit/`）
- **依據**：[`docs/adr/003-power-fantasy-identity.md`](../adr/003-power-fantasy-identity.md)

## 1. 目標
不削弱強勢流派（`ember_mortar`、`sculptor`、`prism_weaver`），專注將 PR #171 `C4` 矩陣中後段偏吃力的 `prism_lens`（A5 `15%`）、`tinker`（A5 `20%`）與 `volt_conductor`（A5 `25%`）拉升至一樣爽快且具代表性成型態。

## 2. 調整明細
- **`prism_lens`（折光稜鏡師）**：
  - `PRISM_LENS_BOUNCE_BONUS`：`0.30 → 0.45`（`S2R-L01`：`0.40 → 0.65`）
  - `PRISM_LENS_MAX_BOUNCES`：`4 → 5`（`S2R-L02`：`6 → 7`）
  - `PRISM_LENS_MAX_HITS_PER_ENEMY`：`3 → 4`（`S2R-L02`：`5 → 6`）
  - `S2R-L03` 焦距脈衝終點純傷：`0.45 → 0.65`
- **`volt_conductor`（雷脈導師）**：
  - `VOLT_CONDUCTOR_PYLON_BONUS`：`0.15 → 0.28`（`S2R-V01`：`0.35 → 0.50`）
  - `VOLT_CONDUCTOR_MAX_PYLON_HOPS`：`3 → 4`（`S2R-V02`：`5 → 6`）
- **`tinker`（原典修補匠）**：
  - `S2R-T01` 校準規尺：每顆中繼點 `+8% → +11%` 全場塔傷
  - `S2R-T04` 原典索引：三原色齊全傷害 `+12% → +18%`（攻速維持 `+18%`）
  - `applyTinkerActBonus`：開局維持 `+1`，進入 Act 2 / 3 改贈 **`+2` 免費重骰**

## 3. 範圍外
- 不削弱 `ember_mortar`、`sculptor`、`prism_weaver`。
- 不更動主線波次／Boss／無盡模式數值。

## 4. 驗收
- L1、L2（更新對應常數與遺物斷言）、L4 Bot 全過。
- `test:balance:matrix --ascensions=0,5 --runs=20 --seed=42` 驗證 `prism_lens` / `volt_conductor` / `tinker` 表現提升且整體維持健康爽度。
