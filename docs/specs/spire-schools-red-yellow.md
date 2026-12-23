# Gate 2 Spec — 紅寶石流派「熔核砲匠（`ember_mortar`）」與黃玉流派「雷脈導師（`volt_conductor`）」

> **狀態**：草案待人類核准（Gate 2）
> **關聯基準**：[`docs/specs/spire-school-prism-lens.md`](./spire-school-prism-lens.md)（藍寶石對標規格）、[`docs/design/spire-2-pillars.md`](../design/spire-2-pillars.md)
> **QA 風險分級**：PR-A1／PR-A2 皆為 **完整 QA**（觸及 `src/core/`、`src/data/`、`tests/`）；PR-B／PR-C 依改動範圍標註。

---

## 1. 核心目標與 6 大流派定位

補齊紅、黃兩色原色專精，與既有 4 流派構成對稱的 **6 大流派**：

| 定位 | `SchoolId` | 名稱 | 核心差異 | 明確代價 |
| :--- | :--- | :--- | :--- | :--- |
| 基準 | `tinker` | 原典修補匠 | 標準規則・每章 +1 免費重骰 | 無（基準教學） |
| 紅原色 | **`ember_mortar`** | **熔核砲匠** | **炎心爐**（`ember_crucible`）連鎖擴大環爆＋紅珠權重 `×2.0` | 非紅主體塔 `75%`（輔助插槽無懲罰） |
| 黃原色 | **`volt_conductor`** | **雷脈導師** | **導雷樁**（`arc_pylon`）拉長電弧、重置衰減、過樁增傷＋黃珠權重 `×2.0` | 非黃主體塔 `75%`（輔助插槽無懲罰） |
| 藍原色 | `prism_lens` | 折光稜鏡師 | 古代稜鏡折轉 60° 藍光束、逐段 `+25%`＋藍珠權重 `×2.0` | 非藍主體塔 `75%`（輔助插槽無懲罰） |
| 混色 | `prism_weaver` | 折光調色師 | 跨色混色塔 1 環折射光環＋折光技 `+25%` | 純單色塔 `80%` |
| 地貌 | `sculptor` | 萬象刻紋師 | 禁用寶石塔・每層免費地貌／石板／牆體卡 | 無寶石塔／無合成 |

### 硬紅線遵循
- **方案 A 純色零異常**：未覺醒純紅／純黃本體與炎心爐／導雷樁共振皆維持**純傷害零異常**；異常仍由跨色插槽／折光／石板／遺物施加。
- **純策略零手速**：炎心爐與導雷樁皆僅於 `PREP` 免費放置或搬移，戰鬥中無需即時操作。
- **確定性模擬**：不新增任何 `Map`／`Set`／閉包至 `GameState`；連鎖／防迴圈集合僅存於函式區域變數。
- **跨學派零汙染**：紅／黃新機制僅分別於 `state.schoolId === 'ember_mortar'` 與 `'volt_conductor'` 下啟用。

---

## 2. 紅寶石流派：`ember_mortar`（熔核砲匠）

### 2.1 場上互動機關：炎心爐（`ember_crucible`）
- **新增 `TileKind` & `TerraformCardKind`**：`'ember_crucible'`（佔格擋路，納入尋路阻擋檢查，可透過 `demolish_kit` 或免費搬移調整；**僅 `ember_mortar` 可抽得與放置**）。
- **免費搬移（`PREP` 專用）**：新增 `Command`: `{ type: 'MOVE_SCHOOL_FIXTURE'; from: HexCoord; to: HexCoord }`（可共用予 `arc_pylon`），僅於 `PREP`、不堵死路徑且目標格合法時生效。
- **純 JSON 狀態（無需額外 Map/Set）**：可直接由 `state.tiles[key] === 'ember_crucible'` 判斷，不新增冗餘陣列。

### 2.2 連鎖爆破規則（`resolveEmberCrucibleChain`）
- **觸發條件**：`state.schoolId === 'ember_mortar'` 時，紅寶石主體塔的六角環爆（中心格＋外環 6 格）覆蓋到任一座 `ember_crucible`。
- **共振效果**：
  - 被波及的 `ember_crucible` 立即以自身為中心引爆一次 **熔核共振**（`radius = 2` 格，中心 100%、內環 75%、外環 45%；基礎傷害為觸發源傷害的 **`+30%` 增幅，即 `×1.30`**）。
  - 若該次共振範圍覆蓋另一座尚未於本次攻擊觸發過的 `ember_crucible`，可繼續連鎖引爆。
- **常數（匯出於 `src/core/schools.ts`）**：
  - `EMBER_MORTAR_NON_RED_MULT = 0.75`
  - `EMBER_MORTAR_RED_WEIGHT_MULT = 2.0`
  - `EMBER_MORTAR_CRUCIBLE_BONUS = 0.30`（`S2R-E01` → `0.50`）
  - `EMBER_MORTAR_MAX_CHAINS = 3`（單次攻擊最多連鎖幾座炎心爐；`S2R-E02` → `5`）
  - `EMBER_MORTAR_MAX_HITS_PER_ENEMY = 2`（單敵單發最多吃幾次共振；`S2R-E02` → `3`）
- **防無窮迴圈**：區域 `triggered = new Set<string>()` 紀錄已引爆炎心爐 `hexKey`，每次攻擊每座炎心爐最多引爆 1 次。
- **視覺事件**：每座引爆的炎心爐獨立推入環爆事件供渲染層繪製橙紅熔核衝擊波。

### 2.3 起手套件與章節獎勵
- **開局套件（`applyEmberMortarRunStartKit`）**：贈送 `2` 張 `ember_crucible` 地貌卡至手牌；候選抽色紅珠權重 **`×2.0`**（單顆 `33.3% → 50.0%`，五選一至少 1 顆紅珠 `86.8% → 96.9%`）。
- **每章擴張（Act 2／Act 3）**：額外贈送 `+1` 張 `ember_crucible` 卡。

### 2.4 專屬遺物（`S2R-E01..E03`）與奇遇事件
| ID | 名稱 | 效果 |
| :--- | :--- | :--- |
| `S2R-E01` | 熔爐核心 | 炎心爐共振增傷 `+30% → +50%` |
| `S2R-E02` | 連環火藥 | 最大連鎖數 `3 → 5`，單敵單發最大共振命中 `2 → 3` |
| `S2R-E03` | 鑄造工坊 | 獲得時立即贈 `1` 張 `ember_crucible` 卡，且每次進入新 Act 額外 `+1` 張 |

- **專屬事件 `s2e_ember_mortar_foundry`（熔核鍛爐，`schoolId: "ember_mortar"`，3× 權重）**：
  - 選項 A：`淬鍊爐火（maxHp -2）` → 獲得 `S2R-E01`（若已擁有則 `+65G`）。
  - 選項 B：`增築炎爐` → 獲得 `2` 張 `ember_crucible` 卡。

---

## 3. 黃玉流派：`volt_conductor`（雷脈導師）

### 3.1 場上互動機關：導雷樁（`arc_pylon`）
- **新增 `TileKind` & `TerraformCardKind`**：`'arc_pylon'`（佔格擋路，納入尋路阻擋檢查，可透過 `demolish_kit` 或共用 `MOVE_SCHOOL_FIXTURE` 免費搬移；**僅 `volt_conductor` 可抽得與放置**）。

### 3.2 接力電弧規則（`resolveVoltChainWithPylons`）
- **觸發條件**：`state.schoolId === 'volt_conductor'` 時，黃玉主體塔的連鎖彈射在搜尋下一跳目標時，會同時將**未於本次電弧造訪過的 `arc_pylon`** 納入候選節點（優先距離不變，或當敵人不在範圍內時可跳向導雷樁接力）。
- **接力效果**：
  - 跳至 `arc_pylon` 時：**不消耗敵人命中上限、重置當前跳躍衰減倍率、每經過一座導雷樁額外 `+20%` 增傷**（乘上累積倍率），並將下一跳搜尋距離 **`2 → 3` 格**。
  - 若另一座 `arc_pylon` 落在 `3` 格內，電弧可經兩根導雷樁接力橫跨迷宮。
- **常數（匯出於 `src/core/schools.ts`）**：
  - `VOLT_CONDUCTOR_NON_YELLOW_MULT = 0.75`
  - `VOLT_CONDUCTOR_YELLOW_WEIGHT_MULT = 2.0`
  - `VOLT_CONDUCTOR_PYLON_BONUS = 0.20`（`S2R-V01` → `0.35`）
  - `VOLT_CONDUCTOR_PYLON_RANGE = 3`（經過導雷樁後的下一跳距離）
  - `VOLT_CONDUCTOR_MAX_PYLON_HOPS = 3`（單鏈最多經過幾座導雷樁；`S2R-V02` → `5`）
- **防無窮迴圈**：區域 `visitedPylons = new Set<string>()` 紀錄已造訪導雷樁 `hexKey`，單鏈內每座導雷樁最多經過 1 次，且受 `MAX_PYLON_HOPS` 限制。
- **視覺事件**：將 `arc_pylon` 座標一併放入既有 `chain`／`lightning` 折線事件節點，渲染層可一眼看清電弧如何在樁與怪之間折返跳躍。

### 3.3 起手套件與章節獎勵
- **開局套件（`applyVoltConductorRunStartKit`）**：贈送 `2` 張 `arc_pylon` 地貌卡至手牌；候選抽色黃珠權重 **`×2.0`**（單顆 `33.3% → 50.0%`，五選一至少 1 顆黃珠 `86.8% → 96.9%`）。
- **每章擴張（Act 2／Act 3）**：額外贈送 `+1` 張 `arc_pylon` 卡。

### 3.4 專屬遺物（`S2R-V01..V03`）與奇遇事件
| ID | 名稱 | 效果 |
| :--- | :--- | :--- |
| `S2R-V01` | 超導線圈 | 每次經過導雷樁增傷 `+20% → +35%` |
| `S2R-V02` | 高壓矩陣 | 單鏈最大導雷樁接力數 `3 → 5`，且接力距離 `3 → 4` 格 |
| `S2R-V03` | 避雷工坊 | 獲得時立即贈 `1` 張 `arc_pylon` 卡，且每次進入新 Act 額外 `+1` 張 |

- **專屬事件 `s2e_volt_conductor_spire`（雷弧避雷塔，`schoolId: "volt_conductor"`，3× 權重）**：
  - 選項 A：`注入過載（maxHp -2）` → 獲得 `S2R-V01`（若已擁有則 `+65G`）。
  - 選項 B：`立樁引雷` → 獲得 `2` 張 `arc_pylon` 卡。

---

## 4. Schema、UI 與視覺規範

- **`SchoolId`**：擴充為 `'tinker' | 'ember_mortar' | 'volt_conductor' | 'prism_lens' | 'prism_weaver' | 'sculptor'`。
- **Zod Schema**：同步更新 `src/data/spire-v2-schema.ts`、`src/data/schema.ts`、`src/core/invariants.ts`（`ember_crucible` / `arc_pylon` 列入阻擋格清單；無孤立資料結構）。
- **6 流派選擇 UI**：桌面改為 `3×2` 網格（手機直向 `2×3`、橫向可捲動精簡卡片），保留零文字圖示風格與單一基準色：
  - `ember_mortar`：`#f43f5e`（烈焰紅）
  - `volt_conductor`：`#facc15`（雷霆黃）
- **角色形象圖**：新增 2 張高辨識度 `360×480` WebP（[`ember_mortar.webp`](../../src/assets/schools/ember_mortar.webp)、[`volt_conductor.webp`](../../src/assets/schools/volt_conductor.webp)），雙眼對齊 `(180, 192)`（`x=50%, y=40%`）與既有 4 張完全一致。

---

## 5. 明確不在範圍內（Out of Scope）

- 不改動 `tinker`／`prism_lens`／`prism_weaver`／`sculptor` 的既有數值與行為。
- 不讓純紅／純黃或炎心爐／導雷樁附加額外異常狀態（嚴守方案 A 純色零異常）。
- 不新增即時戰鬥手動操作。
- 未經人類核准不執行 `--update-snapshots`。

---

## 6. PR 切分（嚴守 ≤ 600 行正式碼軟上限）

| 子任務 | 範圍 | 預估正式碼增刪 | QA 分級 |
| :--- | :--- | :---: | :---: |
| **PR-A1（`ember_mortar` Core+Data）** | `SchoolId` 擴充、`ember_crucible` 地貌卡、`MOVE_SCHOOL_FIXTURE` 共用指令、`resolveEmberCrucibleChain`、`S2R-E01..E03`、專屬事件、單元測試 | `~320–420` 行 | **完整 QA** |
| **PR-A2（`volt_conductor` Core+Data）** | `arc_pylon` 地貌卡、`resolveVoltChainWithPylons`、`S2R-V01..V03`、專屬事件、單元測試 | `~260–360` 行 | **完整 QA** |
| **PR-B（Render + Touch UI + 6 流派排版）** | Canvas2D／PixiJS 繪製炎心爐與導雷樁、移動／預覽手感、`3×2` 選角排版＋2 張眼線對齊形象圖 | `~280–400` 行 | **輕量 QA**（須含 `mobile-responsive.spec.ts`） |
| **PR-C（Bot + Balance + Docs）** | 新增 `ember-mortar.ts`／`volt-conductor.ts` 策略、兩派各 `N=200` A0 驗證（目標 `60%–80%`、0 崩潰／0 軟鎖）、同步文件 | 測試＋文件為主 | **完整 QA**（若動核心調平衡） |

---

## 7. 驗收標準（Definition of Done）

1. **單元測試**：
   - `tests/unit/spire-school-ember-mortar.test.ts`：起手套件、章節獎勵、`MOVE_SCHOOL_FIXTURE` 防堵死、連鎖共振（半徑 +1 / `+30%` / `MAX_CHAINS` / `MAX_HITS_PER_ENEMY` / 防無窮迴圈）、非紅 `0.75×` 代價、紅珠 `×2.0` 權重、`S2R-E01..E03` 與事件、跨學派隔離。
   - `tests/unit/spire-school-volt-conductor.test.ts`：起手套件、章節獎勵、`MOVE_SCHOOL_FIXTURE`、電弧經導雷樁延長跳距 `2→3`、重置衰減、過樁 `+20%`、`MAX_PYLON_HOPS` 防無窮迴圈、非黃 `0.75×` 代價、黃珠 `×2.0` 權重、`S2R-V01..V03` 與事件、跨學派隔離。
2. **全專案驗證**：`verify:l1`、`test:unit` 全綠；兩派各 `N=200` A0 平衡模擬 0 崩潰／0 不變量違規／0 軟鎖，勝率落於健康區間（`60%–80%`）。
3. **視覺與手機**：PR-B 需通過 L5（含 `tests/visual/mobile-responsive.spec.ts`）。
