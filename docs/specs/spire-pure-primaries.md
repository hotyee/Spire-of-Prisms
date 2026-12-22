# 插單／規則調整 Spec：三原色純色塔純化（方案 A）

- **狀態**：草案待 Gate 2 核准（方向已於 2026-12-22 拍板：方案 A＋紅／藍／黃數值角色）
- **影響支柱**：**P2（三原色折光與合成／鑲嵌）**、連動 **P6（跨地形反應）**、**P7（`prism_weaver` / `tinker` / `mirror`）**
- **QA 風險分級**：**完整 QA**（實作時將觸及 `src/core/combat.ts`、`src/data/gems.json` 與既有單元測試）

---

## 1. 目標（Goal）

讓純色三原色塔（紅／藍／黃）在**未覺醒／未混色**時**完全不附帶額外狀態異常**，只保留「傷害、攻速、射程、攻擊方式／幾何形狀」的差異；所有狀態異常（灼燒、緩速／凍結、感電、毒蝕、破甲）統一收斂至 **次色／白光折光（P2）＋地貌／石板（P4）**。

---

## 2. 範圍內（In Scope）

### 2.1 剝離純原色狀態異常（`src/core/combat.ts`）
1. **`executeHit`（`L1838–1841`）**：
   - 取消將純原色本體 `{ color: tower.color, tier: tower.tier }` 與未觸發混色的原色 `socketEntries` 送入 `applyElementalPayloads`（僅保留 `AW-PRISM` / `overcharge >= 2` 既有全五色灌注例外）。
   - 純色塔本體不再上 `burn` / `chill` / `frostAccum` / `freeze` / `shock`，亦不再套用 `SOCKET_VALUES.red.dmgBonus`。
2. **`triggerSocketSupportProcs`（`L1697–1797`）**：
   - 異色原色輔助保留其**幾何副攻擊**（紅 1 環濺射、藍 1 環脈衝、黃連鎖電弧），但**移除**紅燒／藍緩凍／黃感電狀態施加（若塔已達次色／白光折光型態，異常由 `triggerSpire2RefractionOnAttack` 統一施加）。
3. **本色強化純化**：
   - 紅＋紅：保留雙重餘震（移除 `sameColorRed ? 1.4` 灼燒增幅）。
   - 藍＋藍：保留射程 +1、取消穿透衰減（移除 `sameColorBlue ? 0.4` 凍結延長）。
   - 黃＋黃：保留彈射 +3 次、跳距 2→3 格、衰減減緩（本就零異常）。

### 2.2 補齊次色／白光折光異常來源（`src/core/combat.ts` `L1095–1188`）
| 折光型態 | 條件 | 異常與效果（統一承接原色異常） |
| :--- | :--- | :--- |
| `orange_flare`（橙晶） | 紅＋黃，`T3+` | 1 環灼燒＋火焰範圍爆燃（對帶狀態目標 `+35%`） |
| `green_blight`（綠晶） | 藍＋黃，`T3+` | **補上感電 `shock`** ＋劇毒 `poison`＋破甲 `-8`＋連鎖 1 鄰敵 |
| `purple_shatter`（紫晶） | 紅＋藍，`T3+` | **補上寒霜 `blue` 緩速／凍結積蓄** ＋破甲 `-14`＋對緩／Boss 真傷 `+35%` |
| `white_prism`（白光） | 紅＋黃＋藍，`T4+` | 維持紅＋黃＋藍全三色異常＋連鎖真傷 |

### 2.3 三原色數值角色重平衡（`src/data/gems.json`）

| 顏色 | 定位 | 攻速 | 射程（T1→T7） | `baseDamage`（T1→T7） | 單體 DPS（T1 / T3 / T4） |
| :--- | :--- | :---: | :---: | :--- | :---: |
| **紅 `red`** | **高傷・慢速・環爆** | `0.65` | `[3,3,3,4,4,4,5]` | `[42, 80, 175, 325, 595, 1085, 1980]` | `27.3 / 113.8 / 211.3` |
| **藍 `blue`** | **中傷・長射・貫穿** | `0.90` | `[4,5,5,6,6,7,8]` | `[28, 54, 128, 240, 440, 800, 1460]` | `25.2 / 115.2 / 216.0` |
| **黃 `yellow`** | **低傷・高頻・連鎖** | `1.25` | `[3,3,3,3,4,4,5]` | `[16, 30, 72, 145, 270, 495, 910]` | `20.0 / 90.0 / 181.3` |

同步更新 `gems.json` 的 `chassisSummary` / `socketSummary` / `sameColorSummary` 文案，使其不含純色異常描述。

---

## 3. 範圍外（Out of Scope）

- 不改動 `sculptor` 的地貌／石板異常（`lava` 火、`mire` 毒緩、`slate_shatter` 緩甲、`slate_vuln` 易傷）。
- 不改動 `resolveTerrainReaction` 的觸發公式。
- 不在本 PR 處理 `sculptor` 地形擊殺管線 Bug 或 `mirror` 常數漂移（分開 PR，維持 ≤ 600 行與單一責任）。
- 不改動遺物／規則核心的結構（僅確認無硬崩潰與無死鎖）。

---

## 4. PR 切分與驗證計畫

- **PR-A（核心＋資料＋折光）**：`src/core/combat.ts`、`src/data/gems.json`、新增 `tests/unit/spire-pure-primaries.test.ts`、同步更新 `docs/design/spire-2-pillars.md`（P2）。
- **PR-B（既有測試對齊＋平衡抽檢）**：逐一檢視受影響舊測試（`core.test.ts`、`determinism-and-schema.test.ts`、`m2a-cores-and-relics.test.ts`、`m316-*`、`m320-*`、`m322-*`、`spire-2-0-m18-*` 等）並**僅針對方案 A 設計變更**更新斷言（嚴禁 `.skip` 或放寬不變量）；重跑 `tinker` / `mirror` / `prism_weaver` A0 20 場平衡抽檢與 L1–L4 `verify:smart`，必要時微調 `baseDamage` 或 Act 1 前 3 波血量。

---

## 5. 驗收標準（Acceptance Criteria）

1. 未混色的純紅／純藍／純黃塔（含純同色鑲嵌）攻擊後，目標的 `burnRemaining`、`chillRemaining`、`freezeRemaining`、`frostAccum`、`shockRemaining` 皆維持 `0`。
2. `orange_flare`、`green_blight`、`purple_shatter`、`white_prism` 分別能獨立施加灼燒、毒＋感電、緩速／凍結、三色異常。
3. 紅單發 > 藍單發 > 黃單發；藍射程最長；黃攻速最快。
4. `tinker` / `mirror` / `prism_weaver` A0 20 場 `0` 崩潰、`0` 軟鎖，並回報三色勝率與 Act 1 存活率。

---

## 6. 風險與提醒

- **前期控場歸零**：純藍不再免費緩凍後，Act 1 前 3 波對「迷宮長度＋`mire`／`slate_shatter`」依賴變高；若 A0 抽檢出現大量 `A1-F1~F3` 暴斃，於 PR-B 微調 `gems.json` 或 Act 1 起始血量曲線。
- **既有舊測試數量較多**：約 10–14 份舊單元測試假設純塔帶異常，須逐一區分「測舊行為（更新斷言）」與「測地貌／遺物異常（維持原斷言）」。
- **`CONFIG_HASH` 必變**：改動 `src/data/gems.json` 後須於收尾更新 `current-state.md`。
