# 插單輕量 Spec：`fix/spire-audit-14-alignment` — 14.2 稽核 Bug 修復、文案對齊與 CONFIG_HASH 補強

- **狀態**：已核准（2026-12-26，人類於審閱機制總覽第 14 節後核准）
- **插入位置**：在 PR #163（M1＋M3）之後；是否延後原定里程碑：否
- **QA 風險分級**：**完整**（觸及 `src/core/**`、`src/data/schema.ts`、`src/data/spire-v2-relics.json`、`src/data/spire.json` 與 `CONFIG_HASH`）

## 1. 為什麼現在做
機制總覽稽核（§14.2）盤點出 2 個明確邏輯 Bug（`S2R-B02` 漏乘、`S2R-C11` A7 上限）與多項遺物／學派／註解文案落差，且 `spire-v2-relics.json` 尚未納入 `CONFIG_HASH`。本次以**維持現行平衡**為原則，一次收斂這些落差，並附上 §14.1 舊系統清理的分階段 PR 計畫供人類決定。

## 2. 範圍
- **範圍內**：
  1. 修復 `S2R-B02`（無盡日晷）：`getLocalAltarSlateMult` 補乘 `1.4×`，與 `getAltarSlatePowerMult` 一致涵蓋全部 6 種祭壇石板。
  2. 修復 `S2R-C11`（蝕影標本）：於 `GameState` 新增可選計數欄位 `eclipseSpecimenGained?: number`，改呼叫既有 `applyEclipseSpecimenOnKill`，確保 A0（15 HP）與 A7+（12 HP）皆嚴格上限 `+6 maxHp`。
  3. 納入 `spire-v2-relics.json`（`SPIRE2_RELICS_DATA`）至 `validateGameConfig` 的 `CONFIG_HASH` 計算。
  4. 文案／註解對齊現行實作（零數值膨脹）：`S2R-C01`、`S2R-C02`、`S2R-C07`、`S2R-V01`（含 `spire.json` `arc_pylon`）、`S2R-E01`、`S2R-L01`、`S2R-T03`（`shouldGrantMemoReward` 註記為相容 helper）、`pulsedHexes`／`applyMergeRefractionPulse` 註解、`slate_alchemy`（`+1G`）、`spire2.ts` 無傷獎註解、`tinker` 免費重骰說明（含預設 `architect` 基礎 1 次，實為 Act 1 共 2 次、後續每章多 1 次）。
- **範圍外（明確不做）**：
  - 不實作 `S2R-C01` 5 層易傷、`S2R-C02` 放牆退費、`S2R-C07` 緩速裂痕或 `pulsedHexes` +30% 戰鬥效果（避免未經評估的平衡膨脹）。
  - 本 PR **不刪除** §14.1 任何舊版事件／資料檔與其既有單元測試（計畫見第 5 節）。

## 3. 規則與數值
- `S2R-B02` 祭壇倍率：`(schoolId === 'sculptor' ? 1.3 : 1.0) * (has('S2R-B02') ? 1.4 : 1.0)`。
- `S2R-C11` 擊殺菁英／Boss：改以 `state.eclipseSpecimenGained ?? 0 < 6` 判定，不再寫死 `state.maxHp < 21`。
- `CONFIG_HASH`：新增 `spire2Relics: raw.spire2Relics ?? SPIRE2_RELICS_DATA`。

## 4. 驗收條件
- [ ] （L2）單元測試驗證 `S2R-B02` 對 `slate_purity`／`slate_solo`／`slate_axis`／`slate_prism_amp`／`slate_path_haste` 與 `slate_sniper` 皆套用 `1.4×`（與 `sculptor` `1.3×` 疊乘為 `1.82×`）。
- [ ] （L2）單元測試驗證 `S2R-C11` 在 A7（12 HP）下最多增加 `+6 maxHp`（`12 → 18`），A0 下最多增加 `+6`（`15 → 21`），且存檔往返保留 `eclipseSpecimenGained`。
- [ ] （L2）單元測試驗證 `spire2Relics` 變動會改變 `CONFIG_HASH`。
- [ ] （L1–L4）`npm run verify:smart` 全綠。
- [ ] 人類試玩重點 2 項（Gate 5）：確認黑市／選物介面遺物描述與實際效果一致；確認 `S2R-B02` 搭配祭壇石板數值符合預期。

## 5. 切片規劃（含 §14.1 舊系統清理提案，待人類另行核准）
- **本 PR 預估增刪行數**：正式程式碼約 **~70 行**（單一 PR，遠低於 600 行上限）。
- **§14.1 舊系統清理拆 PR 草案（本 PR 不執行）**：
  - **PR-Clean-1（低風險）**：移除退役事件死碼（`spire-events.ts`、`spire2-events.ts`、`spire-v2-events.json`、`commands.ts` 事件/黑市手牌死分支與 4 支直接匯入事件 helper 的舊測試斷言調整）。
  - **PR-Clean-2（中風險）**：清理 `spire2Mode === false` / `!state.spire` 舊分支與 `awakenings.json`／`rule-cores.json`／`relics.json` 中僅供舊模式使用的邏輯。
  - **PR-Clean-3（高風險・需先確認是否放棄經典模式）**：決定是否移除 `src/data/maps.json`、`meta.json` 星圖解鎖館與 `tests/sim --mode=legacy`，並重寫所有綁定 `maps.json` 的舊測試與 L5 基線。

## 6. 風險與回滾
- 是否變動 `configHash`：**是**（因納入 `spire-v2-relics.json` 並修正該檔描述文字）。
- 是否影響存檔相容性：**否**（`eclipseSpecimenGained` 為可選欄位，舊存檔預設為 `0`）。
- 回滾方式：`git revert` 本 PR 單一 commit 即可完整回復。
