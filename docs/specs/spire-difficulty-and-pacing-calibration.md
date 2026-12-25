# 插單輕量 Spec：Spire 2.0 難度、抽池、經濟與 Ascension 校準（第三步-B）

> **狀態**：人類核准（2026-12-25）
> **對應項目**：難度與節奏重構第三步-B（零噁心機制的資料驅動校準與 `CONFIG_HASH` 補強）
> **插入位置**：PR #154（4 節點星盤瘦身）、PR #155（Bot v2 與 6 流派矩陣）、PR #156（第三步-A 普通／菁英結構重構）之後
> **QA 風險分級**：**完整 QA**（觸及 `src/core/**`、`src/data/**`、數值平衡與 `CONFIG_HASH`）

---

## 1. 為什麼現在做

- PR #156（第三步-A）成功把非 Boss 威脅拉高（**A10 `NBoss%` `24.5% → 34.9%`**、`A10 tinker` `90% → 65%`），但新增的怪量與指揮官也同步推高擊殺金幣（`avgKills = 501.5`），使 Bot v2 勝率仍停在 **A0 `93.3%` / A5 `85.8%` / A10 `69.2%`**。
- 本批將所有 Spire 2.0 平衡旋鈕資料化進 `src/data/spire.json`（並將 `spire.json` 與 `spire-encounters.json` 納入 `CONFIG_HASH`），同時以零噁心機制校準抽池、波次坡度、擊殺／過關金幣、Ascension 1–10 階梯與 `prism_lens` / `volt_conductor` 橫向微調。

---

## 2. 範圍

### 範圍內
1. **資料化與 `CONFIG_HASH` 補強**：
   - 於 `src/data/spire.json` 新增 `spire2PoolLevels`、`waveScaling`、`spire2Economy`、`ascensionTuning` 四個區塊，並於 `src/data/spire-schema.ts` 以 Zod 驗證。
   - 於 `src/data/schema.ts` 的 `validateGameConfig` 將 `SPIRE_DATA` 與 `SPIRE_ENCOUNTERS` 納入 `CONFIG_HASH`。
2. **數值校準（零噁心機制）**：
   - 收緊 `spire2PoolLevels`（Act 1 `[62,34,4,0,0]`、Act 2 `[24,56,20,0,0]`、Act 3 `[4,42,44,10,0]`）。
   - 校準 `waveScaling`（`baseHp 108`、`hpExp 1.262`、`actHpMult [1.0, 1.18, 1.48]`、`eliteHpMult 1.66`、`bossHpMult 10.6`）。
   - 收斂 `spire2Economy`（`flawlessGold 10`、`clearGoldBase 14`、`clearGoldPerFloor 1.6`、`clearGoldEliteBonus 18`、`clearGoldBossBonus 35`、`goldRewardBase 20`、`goldRewardPerAct 8`）與 `src/data/enemies.json` 中高階非 Boss 擊殺金幣。
   - 強化 `ascensionTuning`（A1 `1.16`、A6 `1.12`、A8 Boss 甲 `+20`、A9 過關金 `0.85`、A10 `1.22`），並同步更新 `src/data/meta.json` 文案。
   - 橫向微調：`VOLT_CONDUCTOR_PYLON_BONUS 0.20 → 0.15`、`PRISM_LENS_BOUNCE_BONUS 0.25 → 0.30`、`EMBER_MORTAR_CRUCIBLE_BONUS 0.30 → 0.24`、`SCULPTOR_TOWER_DAMAGE_MULT 0.88 → 0.94`（同步更新 `SCHOOL_DEFS` 與 `spire.json` 說明）。

### 範圍外（明確不做）
- **嚴禁任何噁心機制**：不加鎖塔、不加腐化格／不可建造格、不加隨機遺物剝奪、不加逆向行軍、不加閃避／免疫／反隱。
- 不動 `src/ui/`、`src/render/` 與 L5 黃金截圖基線。
- 不清理舊版事件死碼。

---

## 3. 驗收條件

- [ ] （L1）`npm run verify:l1` 全綠。
- [ ] （L2）`npm run test:unit` 全綠；新增 `tests/unit/spire-difficulty-calibration.test.ts` 驗證 Zod Schema、抽池總和 100、`CONFIG_HASH` 納入 `spire` 與 `spireEncounters`、A9 `clearGold >= 1`、`meta.json` 文案一致。
- [ ] （L3 矩陣，Bot v2 `N=20/cell`, `seed=42`）：
  - 6 流派平均勝率：**A0 `68%–84%`**、**A5 `42%–62%`**、**A10 `18%–38%`**（單調遞減，每階差距 `≥ 15%`）
  - 非 Boss 壓力：A10 `NBoss% ≥ 35%`、`LkWin > 0.2`、A10 `A2%` 落在 `65%–92%`
  - 流派極差：A0 單流派 `≥ 55%`（極差 `≤ 20%`）；A10 單流派 `≥ 10%`（極差 `≤ 25%`）
- [ ] （L3）`npm run test:balance`（A0 `N=200`, `monkey = 0%`, 色差 `≤ 12%`）。
- [ ] （L4）`npm run test:bot` PASS（0 軟鎖／0 崩潰／0 不變量違反）。
- [ ] （Gate 5 人類試玩重點）：
  1. Act 1 F1–F4 開荒是否有真實「需要拉迷宮＋合成 T2」的張力而不卡死。
  2. 黑市是否需要在遺物／石板／修復包／留錢重骰之間做真實取捨。
  3. A10 實戰是否從「一次過」轉為「每章都有危機感、通關有成就感」。

---

## 4. 切片規劃

- 預估正式程式碼增刪：約 `120–160` 行（遠低於 600 行軟上限，單一 PR 完成）。

---

## 5. 風險與回滾

- 是否變動 `CONFIG_HASH`：**是**（且本 PR 將 `spire.json` 與 `spire-encounters.json` 納入雜湊）。
- 是否影響存檔相容性：**否**（不改 `GameState` 欄位結構）。
