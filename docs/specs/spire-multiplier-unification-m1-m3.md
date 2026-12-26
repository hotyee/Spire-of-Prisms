# Spec: Spire 2.0 乘區統一與白光／光環收斂（M1 + M3）

- **狀態**：已核准（Human Approved — 2026-12-26）
- **QA 風險分級**：**完整 QA**（觸及 `src/core/**`、`src/data/**`、`src/ui/**` 與 `tests/**` 既有斷言）

---

## 1. 背景與問題定義

乗區盤點顯示 Spire 2.0 存在兩項主要膨脹來源：
1. **B2 塔面板乘區與 B3 學派／遺物傷乘區內部大量 `*=` 連乘**：例如 `prism_weaver` 疊加 `C03 × C05 × P01(3鄰) × P03 × C11` 達 `×3.81`（改為加算僅 `×2.64`，光連乘就白膨脹 `+44%`），大幅拉開普通局與神裝局的戰力差距。
2. **白光稜鏡（`white_prism`）6 異常 100% 滿強度＋`prism_weaver` 光環偏高**：單座白光塔壓縮所有單／次色分工空間；鄰塔光環（`+18%/+10%`、`P01` `+28%/+16%`）疊加 3 鄰時過強。

---

## 2. 本次範圍（Scope）

### 範圍內（In Scope）
- **M1（統一加算桶）**：
  - 將 `getTowerBaseDamage` 的面板增傷（純色本色、祭壇石板、古代稜鏡、高台、遺物 `S2R-C12`、`RL-04/16/23/24/27`、覺醒／專精）與 `getSchoolTowerDamageMult` 的遺物／光環增傷（`S2R-T01/T04/T05`、`S2R-C03/C05`、`S2R-B04`、`prism_weaver` 光環、`S2R-P03`）合併為單一加算桶：
    `rawChassis * schoolChassisMult * Math.max(0.1, 1 + towerPanelBonus + schoolRelicBonus)`
  - 將 `S2R-C11`（對菁英／Boss `+18%`）移入 `dealDamageToEnemy` 的既有加算 `relicBonus` 桶（與 `RL-15`、`S2R-C14/C16/C19` 同區相加）。
  - `inspector-panel.ts` 改用 `getTowerUnifiedBaseDamage` 顯示真實塔基傷。
- **M3（白光與光環收斂）**：
  - `getTowerColorStatusValues`：`white_prism` 全 6 種異常強度乘上 `0.70`（維持全能萬金油，不取代單／次色專精）。
  - `prism_weaver` 鄰塔折射光環：基礎 `+18% 傷 / +10% 速` → **`+12% 傷 / +6% 速`**；`S2R-P01 調色盤稜鏡`：`+28% 傷 / +16% 速` → **`+18% 傷 / +10% 速`**（上限仍為 3 鄰）。
  - 同步更新 `spire-v2-relics.json`、`schools.ts`、`spire2.ts`、`screens.ts` 對應說明文字。

### 範圍外（Explicitly Out of Scope）
- **保留既有異常共享計時器**（不更動 `applySpire2ColorStatus` 疊層／刷新時間規則）。
- 不含 **M2**（炎心爐重疊遞減／導雷樁線性疊加）。
- 不含 **M4**（`S2R-C01 折角日晷` 重做）。

---

## 3. 驗收標準

1. `npm run verify:l1`、`npm run test:unit`、`npm run test:balance`、`npm run test:bot` 全數通過（不放寬門檻）。
2. 新增 `tests/unit/spire-multiplier-unification-m1-m3.test.ts` 驗證 B2+B3 統一加算無連乘、`S2R-C11` 與 `relicBonus` 加算、`white_prism` 0.70× 強度、`prism_weaver`／`S2R-P01` 新光環數值、保留共享計時器與存檔往返確定性。
3. `src/**` 改動行數遠低於 600 行軟上限；CI `visual` 若因 `src/ui/screens.ts` 觸發，確認文字修改以外無任何盤面跑版。
