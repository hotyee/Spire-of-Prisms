# Spire of Prisms 2.0 — 現行八大支柱設計總表（Living Pillar Spec）

> **地位**：本文件為 **Spire of Prisms（稜鏡尖塔・斷光紀）** 唯一現行設計事實來源（Single Source of Truth）。
> **對齊基準**：`main` `ac720a3`（PR #91 已合併）｜`CONFIG_HASH: e026a413`｜驗證日期：2026-12-22。
> **使用紀律**：討論任何新功能或平衡前，先對齊本表「現行規則」與「明確不做／已淘汰」；若要改動已拍板規則，須先開 Spec（或 `Mx.y` 插單）並在合併時同步更新本表。
> **舊文件對照**：`docs/02-gdd.md`、`docs/04-balance-and-tuning.md`、`docs/design/spire-of-prisms-blueprint.md`、`docs/specs/spire-2-0-master-spec.md` 均已由本表取代，僅作歷史查閱。

---

## 全域硬紅線（全支柱共通）

- **純策略零手速**：禁止閃避（Miss）、完全免疫、對空限定塔、反隱門票；戰鬥支援暫停與 `1x / 2x / 4x`。
- **Headless Core & 確定性**：`src/core/` 禁用 DOM／`Math.random()`／`Date.now()`；一律走 `SeededRNG` 與 `FIXED_DT`，存檔 Bit-exact。
- **資料驅動**：石板／地貌卡／事件／遺物／遭遇／Boss 存於 `src/data/*.json` 並經 Zod 驗證。
- **開局 100% 開放、無農度**：靠 Ascension 0–10、Seed 分享碼與通關殿堂驅動重玩。

---

## P1. 幾何迷宮與空間（Hex Board & Pathing）

### 現行已拍板規則
- **單一持久六邊形星盤擴張**：起始半徑 `SPIRE_BASE_RADIUS = 5`（Act 1 `r=5` → Act 2 `r=6` → Act 3 `r=7`，見 `src/core/spire.ts`）。原有塔、牆、地形、高台與中繼點 100% 保留於中央；Act 過渡由玩家從 **9 種擴張形狀池**（`ring` / `long_axis` / `waist` / 6 方向側翼 `wing_*`）三選一（持 `S2R-C03` 擴至四選一）。
- **防堵死與即時預覽**：所有放置牆體、地形、中繼點與折躍門前均須通過 `findFullPath` 防堵死檢查（納入 `getActiveWarpPair`）。
- **牆體保護（PR #89 定案）**：
  - `lava` / `mire` / `vein` **禁止覆蓋石牆**（僅可鋪於空地，如需拆牆須先拆除）。
  - 路徑石板（`path`）僅可鋪於空地；阻擋型卡（`checkpoint` / `plateau` / `chasm` / `ancient_prism`）可「點石成地貌」（空地或石牆）。
  - `previewSculptorWall`（`sculptor` 每波 `PREP` 免費建牆 4 面）禁止蓋在石板、特殊地形（`vein` 除外）、起終點與中繼點上。
- **地形阻擋角色**：`plateau`（高台：+1 射程、+10% 傷、阻擋地面怪）、`chasm`（深淵：阻擋地面怪、藍光貫穿延距 +2 並 +15% 聚焦傷）、`ancient_prism`（古代稜鏡：2 格內塔 +15% 傷 / +1 射程 / 折射藍光）。

### 與其他支柱的咬合點
- 路徑長度與 120° 急轉彎直接連動 **P8** 遺物（`S2R-C01` 折角日晷、`S2R-C03` 拓荒羅盤）與 **P4** 地貌／石板踩踏頻率。
- 擴張後產生的外環 1 格連動 `S2R-C12`（無垠邊界：+25% 塔傷與地貌／石板效果）。
- **P7** `sculptor` 不走 `PLACE_5`，改靠每層 `PREP` 4 面免費牆（`SCULPTOR_FREE_WALLS_PER_FLOOR = 4`）維持造迷宮節奏。

### 明確不做／已淘汰
- ❌ 舊版矩形 `11×9 → 13×11 → 15×13` 星盤（已被正六邊形 `r=5→6→7` 取代）。
- ❌ 怪物拆牆、牆體耐久度。
- ❌ 地貌卡（`lava` / `mire` / `vein`）靜默抹除石牆。

### 目前待決／已知問題
- 無重大邏輯缺口；擴張與外環手感待真人試玩驗證。

---

## P2. 三原色折光與合成／鑲嵌（Tri-Color & Refraction）

### 現行已拍板規則
- **抽池只出三原色**：`PRIMARY_GEM_COLORS = ['red', 'yellow', 'blue']`（`src/core/spire2.ts`）。
- **純原色零異常（方案 A，PR #95）**：未覺醒純紅／藍／黃塔（含純同色與異色原色輔助）**不施加任何異常**，只以傷害／攻速／射程／幾何形狀區分：
  | 顏色 | 定位 | 攻速 | 射程（T1→T7） | `baseDamage`（T1→T7） |
  | :--- | :--- | :---: | :---: | :--- |
  | 紅 `red` | 高傷・慢速・環爆 | `0.65` | `[3,3,3,4,4,4,5]` | `[42, 80, 175, 325, 595, 1085, 1980]` |
  | 藍 `blue` | 中傷・長射・貫穿 | `0.90` | `[4,5,5,6,6,7,8]` | `[28, 54, 128, 240, 440, 800, 1460]` |
  | 黃 `yellow` | 低傷・高頻・連鎖 | `1.25` | `[3,3,3,3,4,4,5]` | `[16, 30, 72, 145, 270, 495, 910]` |
- **三原色 → 次色 → 白光折光形態**（`resolveRefractionForm`，統一承接 **3 核心異常：疊層毒／緩速／易傷**）：
  | 形態 ID | 條件 | 效果摘要 |
  | :--- | :--- | :--- |
  | `orange_flare`（橙晶） | 紅＋黃，`T3+` | 1 環範圍爆裂＋**易傷 `Vuln`**（對帶狀態目標 `+35%` 爆發） |
  | `green_blight`（綠晶） | 藍＋黃，`T3+` | 連鎖 1 鄰敵＋**疊層劇毒 `Poison`** |
  | `purple_shatter`（紫晶） | 紅＋藍，`T3+` | **純緩速 `30%`**＋對緩速／Boss 額外真傷 |
  | `white_prism`（白光） | 紅＋黃＋藍，`T4+` | **毒＋緩速＋易傷三全**＋全方向折光連鎖真傷 |
- **合成折光脈衝**：`applyMergeRefractionPulse` 在五選一觸發升級時，標記周圍 1 環六角格為充能（`pulsedHexes`，下波 `+30%` 效果）。
- **小樣本色彩差異觀察**（2026-12-22 舊數值 A0 N=20）：方案 A 數值重平衡後待 **PR-C** 重跑確認。

### 與其他支柱的咬合點
- 直接驅動 **P7** `prism_weaver`（跨色混色光環）與 `tinker`（`S2R-T04` 三色齊全加成）。
- 折光狀態（毒／緩速／易傷）是 **P6** 四大跨地形反應的核心觸發源。

### 明確不做／已淘汰
- ❌ 舊版 5 色基礎抽池（綠／紫不再直出）與 16 種固定覺醒表。
- ❌ `resonance`（共鳴鍊成師）流派及其專屬機制已退役清除。
- ❌ 純紅／藍／黃原色塔與未覺醒原色輔助自帶異常狀態。

### 目前待決／已知問題
- PR-C 重跑四流派 A0 20 場驗證新三原色數值與 `yellow` 勝率。

---

## P3. 彈性留 1、抽池與經濟（Elastic Draft, Pool & Economy）

### 現行已拍板規則
- **起始籌碼與無傷獎勵**：`SPIRE2_STARTING_HP = 15`；戰鬥無傷通關固定獲得 `SPIRE2_FLAWLESS_GOLD = 15`（`+15G`；持 `S2R-C09` 再 `+15G` 與 `+1` 免費重骰）。
- **彈性留 1（`PLACE_5`）**：留 1 塔後，其餘 4 顆候選可選「築牆」或「熔解（Melt：`SPIRE2_MELT_GOLD_PER_GEM = 4`，每顆 `+4G`）」。
- **4 階精簡抽池**（`SPIRE2_POOL_LEVELS`）：
  | 等級 | 升級花費 | 機率 `[T1, T2, T3, T4, T5]` |
  | :---: | :---: | :--- |
  | Lv.1 | — | `[80, 20, 0, 0, 0]` |
  | Lv.2 | `25G` | `[40, 52, 8, 0, 0]` |
  | Lv.3 | `45G` | `[10, 60, 30, 0, 0]` |
  | Lv.4 | `70G` | `[0, 40, 48, 12, 0]` |
- **地貌爐心（`sculptor` 對應抽池）**：`Lv.1 → Lv.4` 升級費 `[0, 25, 45, 70]`，全地形／陷阱傷倍率 `1.0 → 1.2 → 1.4 → 1.6`（`getTerrainCoreMult`）。
- **黑市與營地**：黑市販售學派相容遺物、地貌／石板與 3 項服務（複製／升級／移除）；營地提供休整／升級／複製／拆解（持 `S2R-B01` 禁營地回血）。

### 與其他支柱的咬合點
- 彈性熔解與無傷 `+15G` 提供 **P4** 地貌卡／黑市服務與 **P3** 升池的現金流。
- `S2R-C05`（黃金砝碼）提供 `≥60G` 時利息 `+12G` 與每 `50G` `+4%` 塔傷（上限 `+16%`），無黑市漲價副作用。

### 明確不做／已淘汰
- ❌ 舊版 8 級天價抽池（`30 → 420G`）。
- ❌ 舊版 `20 HP` 起始血量。
- ❌ 中繼點溢出轉 `+45G`（隨中繼點無上限改制已於 PR #91 清除）。

### 目前待決／已知問題
- **`sculptor` 經濟缺口**：詳見 **P7**，地形擊殺未走 `dealDamageToEnemy` 導致漏掉擊殺金幣與 `slate_alchemy` `+4G`。

---

## P4. 自造地貌、二階融合與 10 張雙態石板（Terrain, Fusion & Slates）

### 現行已拍板規則
- **7 張非石板地貌／工具卡**（`src/data/spire.json`）：
  | 卡片 | 充能 | 效果 |
  | :--- | :---: | :--- |
  | `plateau` 隆起高台 | `2` | 空地／牆升格高台（+1 射程、+10% 傷、阻擋地面怪） |
  | `vein` 晶脈湧泉 | `2` | 建塔 +8% 攻速、+5% 元素效應；`sculptor` 為純增幅（`0` 直傷、鄰 1 環地貌 `+30%`） |
  | `lava` 熔岩裂隙 | `2` | 每秒 `2.5% maxHp` 火傷（Boss `1%`）＋**易傷 `+25%`**；`sculptor` `1.25×` 單次傷＋易傷 `3s` |
  | `mire` 晶化泥沼 | `2` | **緩速 `-25%`＋疊層劇毒**；`sculptor` `0.65×` 單次傷＋疊毒 `4.5s` |
  | `chasm` 深淵裂隙 | `1` | 阻擋地面怪，藍光貫穿延距 +2、+15% 聚焦傷 |
  | `ancient_prism` 古代稜鏡 | `1` | 2 格內塔 +15% 傷 / +1 射程 / 折射藍光 |
  | `demolish_kit` 爆破開山 | `3` | 免費拆除 3 面既有石牆 |
- **二階融合地形（`fusedTerrain`）**：`lava`/`mire` 放置（或事件／蔓延）時與所有相鄰 `lava`/`mire` 融合；若同時產生多種，該格以 `steam_vent` 優先。移除／覆蓋底層地形時自動呼叫 `pruneOrphanFusions` 清除孤立融合並受不變量檢查保護。
  | 融合 ID | 配方 | 效果（`schools.ts` / `waves.ts`） |
  | :--- | :--- | :--- |
  | `magma_core` 星核岩漿 | `lava + lava` | `1.5×` 地形傷＋**強易傷 `4s`** |
  | `stasis_bog` 時滯沼澤 | `mire + mire` | `0.85×` 地形傷＋**緩速 `40%`**（`0.6×` 速）＋**多層劇毒（2 層 / `5s`）**（無短定身） |
  | `steam_vent` 蒸汽裂口 | `lava + mire` | `1.15×` 地形傷＋鄰格 `60%` 濺射真傷＋自動觸發「熱震」易傷 |
- **10 張雙態共振石板**（`src/core/spire2-world.ts`、`src/data/spire.json`）：
  | ID | 類別 | 塔上效果 | 路徑／地貌效果 | `sculptor` 池 |
  | :--- | :---: | :--- | :--- | :---: |
  | `slate_vuln` | path | — | 踏過 `3s` 易傷 `+25%` | ✅ |
  | `slate_catalyze` | path | — | 引爆 **`40%` 剩餘劇毒總傷**（CD **`2.5s`**，吃鄰格／遺物乘區） | ✅ |
  | `slate_alchemy` | path | — | 此格或鄰格擊殺 **`+4G`** | ✅ |
  | `slate_shatter` | path | — | `2.5s` **緩速 `35%` ＋ 易傷 `+25%`** | ✅ |
  | `slate_rift_amp` | path | — | 依敵人已踏地貌／融合層數（上限 `6`），額外 `+15%/層` 地形傷 | ✅ |
  | `slate_sniper` | altar | 射程 `+2`、傷 `+40%`、速 `-15%` | — | ❌ 排除 |
  | `slate_path_haste` | altar | 鄰每格路徑 `+14%` 攻速 | 放大鄰 1 環地貌與石板傷 **`+25%`** | ✅ |
  | `slate_purity` | altar | 視為多鑲 1 顆同階本色輔助 | — | ❌ 排除 |
  | `slate_echo` | altar | 直擊對 1 鄰敵折射 `35%` 傷 | 放大鄰 1 環地貌／反應傷 **`+35%`** | ✅ |
  | `slate_axis` | altar | 跨鏡軸／中軸 `+25%` 傷 | 鄰 1 環地貌傷 **`+20%`** 並折射 `40%` 給 1 名鄰敵（2 格內） | ✅ |
- **單波臨時蔓延（`S2R-S02`）**：`tempTerrainKeys` 記錄敵人死亡蔓延格，波次結束呼叫 `cleanupTempTerrain` 清除並 `pruneOrphanFusions`。

### 與其他支柱的咬合點
- 融合地形是 `S2R-S03`（每格熔合 `+20%`，上限 `+80%`）與 **P6** 反應的乘區來源。
- `sculptor` 禁用 `slate_sniper` / `slate_purity` / `ancient_prism` / `vein`（在 `createTerraformCard` 單一閘門過濾）。

### 明確不做／已淘汰
- ❌ 舊版 8 張石板池。
- ❌ `slate_catalyze` 舊數值（`25%` / CD `3.0s`）。
- ❌ 舊版 `slate_sniper` / `slate_purity`「自動替換成他牌」文案（現行底層規則為直接排除）。

### 目前待決／已知問題
- 融合地形視覺辨識度與 10 張石板實戰手感待人類試玩確認。
- 需確認 `spire.json` 中 `vein` 仍被列入 `sculptor` 排除與否（`spire-dev-lessons.md` 註記排除 `vein`，而 `schools.ts:487` 有保留 `vein` `+30%` 鄰環增幅邏輯）。

---

## P5. 中繼點與波次節奏（Checkpoints & Pacing）

### 現行已拍板規則
- **極簡純路徑折返點（PR #84–#91 定案）**：
  - **無數量上限**。
  - **每 Act 固定發放 1 個**（不進隨機抽牌、不從事件／菁英戰掉落）。
  - **純粹負責拉長迷宮路徑**（自由插序防堵死）；移出 `isModifiedTerrainHex`，**無詞綴、不可升階、無溢出補償**。
- **仍保留的中繼點連動遺物**：
  - `S2R-C08`（逆行指針）：敵人踏入中繼點時回推 `1` 格（每敵每中繼點 1 次）。
  - `S2R-T01`（校準規尺）：場上每有 1 顆中繼點，全場塔／地貌總傷 `+8%`。

### 與其他支柱的咬合點
- 路徑重塑直接影響 **P1** 路徑長度與 **P4** 地形重複踩踏次數。

### 明確不做／已淘汰（PR #91 已零殘留清除）
- ❌ 中繼點上限 `3 → 6`（`MAX_SPIRE_CHECKPOINTS`）。
- ❌ 5 種中繼點詞綴（`shred` / `gold` / `frost` / `poison` / `burn`）。
- ❌ 中繼點升階 `★ → ★+ → ★★`（`UPGRADE_CHECKPOINT` / `checkpointLevels`）。
- ❌ 中繼點溢出轉獎勵（`grantCheckpointOrOverflow` / `+45G`）。

### 目前待決／已知問題
- PR #84 移除額外中繼點掉落後，**連帶讓 `sculptor` 在 Act 1 迷宮與共振疊層大幅變短**（從 5% 掉到 0%，詳見 **P7**）。

---

## P6. 狀態異常與跨地形反應（Status & Cross-Terrain Reactions）

### 現行已拍板規則
- **只留 3 種核心異常（零重疊、無凍結／短定身）**：
  - **☠ 劇毒 `Poison`**：可疊層持續傷（`poisonStacks[]`），並壓制 `REGEN` / `BOSS_SLAGCORE` 再生 `-70%` 與 `HEALER` 群補 `-50%`。
  - **❄ 緩速 `Chill`**：降低移速 `%`（含 `S2R-C04` 每 10 格強緩速 `50%` 持續 `1.0s`，上限 3 次／怪）。
  - **⚡ 易傷 `Vuln`**：承受**所有傷害**（含真傷）`+25%`。
- **4 大跨地形反應**（`resolveTerrainReaction`，已對齊 3 狀態與 `dealDamageToEnemy`）：
  | 反應 ID | 觸發條件 | 效果 |
  | :--- | :--- | :--- |
  | `thermal_shock`（熱震） | `steam_vent`，或 `lava`/`magma` ×（緩速／`mire`/`stasis`） | `4% maxHp` 真傷（`24–400`，Boss 上限 `1200`）＋**易傷 `3s`** |
  | `venom_flare`（毒爆） | 劇毒 × `lava`/`magma` | `3.5% maxHp` 真傷（`20–350`，Boss 上限 `1000`）＋ `1` 環 `65%` 濺射 |
  | `cryo_shatter`（碎晶） | 緩速 ×（高台或 `steam_vent`） | `5% maxHp` 真傷（`≥30`，Boss 上限 `1500`） |
  | `astral_chain`（星鏈） | 易傷 ×（`ancient_prism` 或 `slate_axis`） | `3% maxHp` 真傷（`18–280`，Boss 上限 `800`）＋連鎖 `2` 名鄰敵（`75%`） |
- **反應共同乘區**（`waves.ts`）：吃 `pulsedHexes`（`1.3×`）、`S2R-B02`（`1.35×`）、`S2R-S03`（每格融合 `+20%`，上限 `+80%`）、`S2R-T01`（每中繼點 `+8%`）、`slate_echo`（`1.35×`）、`slate_path_haste`（`1.25×`）、`slate_axis`（`1.2×`）、`S2R-C12`（外環 `1.25×`）。
- **禁療機制（PR #89）**：`S2R-S04` 使 Boss／菁英踩上改造格附加 `2s` 禁療（`antiHealRemaining`），阻斷 `REGEN`／`BOSS_SLAGCORE` 自癒與 `HEALER` 群補。

### 與其他支柱的咬合點
- 銜接 **P2**（折光狀態）、**P4**（地貌與石板）、**P8**（敵軍再生／護盾詞綴與 `S2R-C04`）。

### 明確不做／已淘汰
- ❌ 繞過 `dealDamageToEnemy` 的反應扣血。
- ❌ 灼燒 `Burn`、感電 `Shock`、獨立破甲 `Shatter`、常規 `Freeze` / `frostAccum` 積蓄條、`stasis_bog` / `S2R-C04` 短定身（Spire 2.0 停用）。

### 目前待決／已知問題
- 觸發優先序為固定 `if` 順序（`thermal_shock > venom_flare > cryo_shatter > astral_chain`），同一格同時滿足多項時只觸發第一個。

---

## P7. 四大現行學派（Active Schools）

### 現行已拍板規則（`src/core/schools.ts`）
| 學派 | 核心規則 | 明確代價 | A0 20 場實測基線（`ac720a3`, `seed=42`） |
| :--- | :--- | :--- | :--- |
| `tinker` 原典修補匠 | 標準規則；每 Act `+1` 免費重骰 | 無（基準教學） | **`50%` (10/20)** · `20.5F` · `A3-F7: 10` |
| `mirror` 鏡像對稱師 | 沿入口→出口鏡軸（`dq = 0`）免費投影虛影牆／塔（`62%` 傷；`S2R-M01` → `80%`） | 本體塔傷 `88%`（對稱成功合計 `150%`） | **`35%` (7/20)** · `20.35F` · `A3-F7: 13` |
| `prism_weaver` 折光調色師 | 開局贈黃／藍 T1 輔助各 1；跨色混色塔向 1 環釋放折射光環（`+18%` 傷 / `+10%` 速，上限 3 鄰塔）＋折光技 `+25%` | 純單色塔傷 `80%` | **`50%` (10/20)** · `20.15F` · `A3-F7: 9, A2-F7: 1` |
| `sculptor` 萬象刻紋師 | 禁用寶石塔與合成；每層免費 3 選 1（`S2R-S05` 4 選 1）地貌／石板卡＋每層 `PREP` 4 面免費牆＋地紋共振（基傷 `28`、`+25%/層` 上限 `20`、Boss `3% maxHp`；`S2R-S01`/`S04` 強化） | 無寶石塔、無合成／覺醒 | **`0%` (0/20)** · `6.0F` · `avgKills: 1.9` · `A1-F7: 20` |

### 與其他支柱的咬合點
- 每個學派各有 5 件專屬遺物（`S2R-T/M/P/S 01–05`）與 1 個專屬奇遇事件（`spire-v2-events.json`）。

### 明確不做／已淘汰
- ❌ `resonance`（共鳴鍊成師）已退役清除。
- ❌ 舊版 `LEGACY_LORD_TO_SCHOOL` 舊介面分流（`LORD_TO_SCHOOL` 僅保留正規化相容映射）。

### 目前待決／已知問題（優先修正）
1. **P0 Bug — `sculptor` 地形擊殺繞過 `dealDamageToEnemy`**：`schools.ts` L583 / L590 / L608 直接扣 `enemy.hp`，`waves.ts:1475` 只做 `splice`，導致漏算 `totalKills`、漏發擊殺金幣、漏觸發 `slate_alchemy` `+4G` 與 `S2R-S02` 蔓延。
2. **P0 平衡 — `sculptor` `A1-F7` 全滅（0/20）**：PR #84 固定 1 中繼點後，即便在 PR #88 也是 `0%`。修完上述擊殺管線 Bug 後需重跑 A0 20 場並評估 Act 1 傷害曲線。
3. **文案／常數漂移 — `mirror` 倍率不一致**：`getSchoolTowerDamageMult` 實際用 `0.88` 本體 / `0.62` 虛影（`S2R-M01`: `0.80`），但 `MIRROR_OWNER_DAMAGE_MULT = 0.75`、`MIRROR_ECHO_DAMAGE_MULT = 0.45` 與 `S2R-M01` JSON 文案（`45% → 65%`）尚未對齊。
4. **平衡 — `mirror`（35%）偏低**：相較 `tinker` / `prism_weaver`（50%），`A3-F7` 尾王壓線比例偏高。

---

## P8. 尖塔流程、敵軍／Boss 與遺物／事件（Spire Loop, Encounters & Relics）

### 現行已拍板規則
- **節奏與層數**：`3 Act × 7 層 = 21 層`（`SPIRE2_FLOORS_PER_ACT = 7`，含 6 層外環命運星門 3 選 1＋第 7 層章節 Boss 門）。Boss 抵達終點**立即敗北**（`state.hp = 0`）；Boss 波護衛漏怪僅扣 `1 HP`。
- **數值曲線**（`src/core/spire.ts`）：`baseHp = round(92 * 1.235^(globalFloor-1) * ascHpMult * affixHpMult)`。
- **9 位《斷光紀》章節 Boss（PR #79–#82，每章 3 隻輪換，23 格圖集）**：
  - Act 1：`BOSS_STONEHIDE`（岩甲巨獸）、`BOSS_SLAGCORE`（爐芯巨蛹）、`BOSS_SHARDMOTHER`（裂鏡母核）
  - Act 2：`BOSS_PHASEWEAVER`（相位編織者）、`BOSS_OBSERVER`（靜默觀測者）、`BOSS_SUNDIAL`（日晷裁決者）
  - Act 3：`BOSS_PRISMDEVOURER`（稜鏡吞噬者）、`BOSS_PALEASTRAL`（蒼白星骸）、`BOSS_KALEIDOSCOPE`（倒影萬花筒）
- **10 個波次詞綴與 18 個軍團**（`src/data/spire-encounters.json`）：包含 4 基礎數值詞綴（`armored` / `swift` / `bulky` / `rich`）與 6 行為詞綴（`shielded` / `haste_turn` / `toxic_wake` / `rally` / `fortified_boss` / `cursed_path`）。
- **36 件零廢件遺物**（`src/data/spire-v2-relics.json`）：12 通用（`S2R-C01..C12`）＋ 4 學派 × 5 專屬（`T/M/P/S 01..05`）＋ 4 章節 Boss 聖印（`S2R-B01..B04`）。依 `pool` 與 `schoolId` 嚴格過濾，不出現廢件。
- **12 個 Spire 2.0 動態事件**（`src/data/spire-v2-events.json`）：8 通用＋4 學派專屬（另有基礎事件定義於 `src/data/spire.json`）。

### 與其他支柱的咬合點
- `S2R-B02`（無盡日晷：PR #87 重做為地貌／融合／反應 `+35%`、敵速 `+18%`）與 `S2R-S03`（共振刻痕：PR #87 重做為每格融合地形 `+20%`、上限 `+80%`）連動 **P4**／**P6**。
- `S2R-C08` / `S2R-C12` / `S2R-S04` / `S2R-S02` 均已於 PR #89 完整接線。

### 明確不做／已淘汰
- ❌ 舊版 `3×5 = 15 層`（現行為 `3×7 = 21 層`）。
- ❌ 舊版 `S2R-S03` / `S2R-B02` 擴充中繼點上限效果（已隨 **P5** 改制重做）。
- ❌ 菁英戰獎勵中繼點。

### 目前待決／已知問題
- `src/core/spire2.ts` L148/L174 舊註解仍寫 `15-floor` / `Floor 4`，實際常數已是 `SPIRE2_FLOORS_PER_ACT = 7`。
- `docs/handoff/current-state.md`（PR #92）尚待修正舊版 `sculptor 80% / tinker 80%` 基線為 2026-12-22 實測值。

---

## 維護方式

- **每次合併影響支柱規則的 PR 時**：同一個 PR 只改本表對應支柱的 1–3 行。
- **每次開新討論前**：先貼「本案影響 P?，現行規則是什麼」，避免重談已淘汰項目。
- **待辦順序建議**：
  1. 修復 **P7** `sculptor` 地形擊殺管線 Bug，重跑四流派 A0 20 場。
  2. 對齊 **P7** `mirror` 殘留常數／`S2R-M01` 文案與 **P8** `spire2.ts` 過期註解。
  3. 視新實測結果調整四流派數值（特別是 `sculptor` A1-F7、`mirror` A3-F7、與 `yellow`）。
  4. 人類試玩驗證 **P4** 融合地形視覺與 10 張石板手感。
