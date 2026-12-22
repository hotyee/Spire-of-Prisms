# Gate 2 Spec — 折光稜鏡師（`prism_lens`）取代鏡像對稱師（`mirror`）

> **狀態**：已實作（PR #101 Core+Data / PR #102 Render+UI / PR-C Bot+Balance+Docs）
> **關聯基準**：[`docs/design/spire-2-pillars.md`](../design/spire-2-pillars.md)（P1／P2／P6／P7）、[`docs/guides/adding-a-new-school.md`](../guides/adding-a-new-school.md)
> **取代對象**：`mirror` 鏡像對稱師（保留 `LORD_TO_SCHOOL` 舊存檔／種子碼正規化映射至 `'prism_lens'`）
> **QA 風險分級**：實作 PR 皆為 **完整 QA**（觸及 `src/core/`、`src/data/`、`tests/` 既有斷言）

---

## 1. 核心目標與定位（一句話差異）

- **唯一核心差異**：把藍寶石的「60° 軸線貫穿」升級為**全盤折光雷射迴路**——玩家在星盤放置／旋轉**古代稜鏡（`ancient_prism`）**，藍光束撞上稜鏡後會**依朝向折轉 60° 軸、重置射程並逐段 `+25%` 增傷**，主動編織橫掃迷宮的多段光束！
- **明確代價（Tradeoff）**：
  - **非藍主體塔**（紅／黃為主色）傷害降為 **`75%`**（作為藍塔的**輔助插槽無懲罰**，依然完整享受 `purple_shatter` 緩速、`green_blight` 疊層毒與 `white_prism`）。
  - 普通石牆／岩石／礦脈仍會阻擋藍光束（必須用稜鏡繞彎、用牆逼怪進射線）。
- **硬紅線遵循**：
  - **方案 A 純色零異常**：未覺醒純藍光束與折射增傷本身維持純傷零異常；異常仍由跨色插槽／折光／石板／遺物（如 `S2R-L04`）施加。
  - **純策略零手速**：稜鏡旋轉僅於 `PREP` 免費調整（無限次），戰鬥中無需即時操作。
  - **確定性模擬**：不新增任何 `Map`／`Set`／閉包至 `GameState`；防迴圈集合僅存於函式區域變數。

---

## 2. 核心規則細節

### 2.1 複用 `ancient_prism` 作為轉折稜鏡
- **不新增 `TileKind`**，直接複用既有 `ancient_prism` 與 `state.restoredPrisms`（完整相容現有不變量、尋路與地形卡）。
- 新增純 JSON 可選狀態欄位（`GameState`）：
  ```ts
  prismDirs?: Record<string, number>; // hexKey -> outgoing dirIdx (0..5)
  ```
- **預設朝向規則**：若某顆 `restoredPrisms` 尚未設定 `prismDirs[key]`，光束撞入時預設順時針偏折 `outDir = (inDir + 1) % 6`，保證放下就能立刻折射，不需強制手動設定。
- **免費旋轉指令**：新增 `Command`: `{ type: 'ROTATE_PRISM'; coord: HexCoord }`（可選 `dir?: number`；未給則 `(cur + 1) % 6`），僅於 `PREP` 且 `coord` 為已復原 `ancient_prism` 時生效。

### 2.2 多段折光演算法（`castHexRayChain`）
- 僅在 `state.schoolId === 'prism_lens'` 時對藍寶石主射線啟用（`tinker`／`prism_weaver` 的藍光束行為維持不變，確保零跨學派汙染）。
- 參數常數（匯出於 `src/core/schools.ts`）：
  - `PRISM_LENS_NON_BLUE_MULT = 0.75`（非藍主體塔倍率）
  - `PRISM_LENS_BOUNCE_BONUS = 0.25`（每折射 1 次傷害 `+25%`；`S2R-L01` → `0.40`）
  - `PRISM_LENS_MAX_BOUNCES = 4`（單發最大折射段數；`S2R-L02` → `6`）
  - `PRISM_LENS_MAX_HITS_PER_ENEMY = 3`（同一敵人單發最多吃幾段；`S2R-L02` → `5`）
- **穿透友軍塔 QoL**：在 `prism_lens` 學派下，藍光束**穿透友軍塔**（仍停止於 `wall`／`rock`／`mine`／`void`／邊界），避免自家輔助塔誤切光束迴路。
- **每段結算**：
  - 穿越 `chasm` 依然保留既有 `+2` 延伸格數與 `1.15×` 聚光增傷。
  - 第 `segIdx` 段（`0` 起跳）的傷害倍率 = `(1 + segIdx * bounceBonus) * segmentFalloff`（本色強化取消同段衰減）。
  - 區域 `visited = new Set<string>()` 紀錄 `(prismKey, outDir)`，重覆則立即終止，絕對不會無窮迴圈。
  - 每段獨立推入 `beam` 視覺事件，讓玩家清楚看見折光雷射路徑。

### 2.3 起手套件與章節獎勵
- **開局套件（`applyPrismLensRunStartKit`）**：
  - 贈送 `2` 張 `ancient_prism` 地貌卡至手牌。
  - **提高藍塔出現機率**：候選珠抽色時藍珠權重 **`×2.0`**（`PRISM_LENS_BLUE_WEIGHT_MULT = 2.0`，三原色單顆機率由 `33.3%` 升至 **`50.0%`**，五選一至少含 1 顆藍珠的機率由 `86.8%` 升至 **`96.9%`**；不再放入僅供鑲嵌的 `gemBag` T1 藍寶石）。
- **每章擴張（Act 2／Act 3）**：
  - 額外贈送 `+1` 張 `ancient_prism` 地貌卡至手牌。

### 2.4 雙態石板與現有系統相容性
- **10 張雙態石板全數可用**（`prism_lens` 有寶石塔、無禁用石板）；`slate_axis`／`slate_rift_amp` 與稜鏡迴路形成天然配合。
- **舊存檔與種子碼相容**：
  - `LORD_TO_SCHOOL` 中 `'mirror' → 'prism_lens'`、`'geometer' → 'prism_lens'`。
  - `SchoolId` 替換 `'mirror'` 為 `'prism_lens'`；`src/core/invariants.ts` 新增 `prismDirs` 檢查（key 必須指向 `ancient_prism`、值必須為 `0..5` 整數）。

---

## 3. 5 件專屬遺物（`S2R-L01..L05`）與 1 個專屬事件

| ID | 名稱 | 效果（全部直接咬合折光迴路，零空殼） |
| :--- | :--- | :--- |
| `S2R-L01` | 高透光晶體 | 每次折射傷害疊加 `+25% → +40%` |
| `S2R-L02` | 環形折光鏡 | 最大折射次數 `4 → 6`，單敵單發最大命中段數 `3 → 5` |
| `S2R-L03` | 焦距脈衝 | 光束終點（最後一段末端格或最後撞擊稜鏡）引爆 1 環純傷脈衝（`45%` 當前段傷害） |
| `S2R-L04` | 雙向光軸 | 折射段（`segIdx ≥ 1`）命中的菁英／Boss 額外施加 `2s` 易傷（`Vuln`） |
| `S2R-L05` | 稜鏡工坊 | 獲得時立即贈 `1` 張 `ancient_prism` 卡，且每次進入新 Act 額外 `+1` 張 |

- **專屬奇遇事件 `s2e_prism_lens_observatory`（折射觀星台，`schoolId: "prism_lens"`，3× 權重）**：
  - 選項 A：`調整光路（maxHp -2）` → 獲得 `S2R-L01 高透光晶體`（若已擁有則 `+65G`）。
  - 選項 B：`拓印稜鏡` → 獲得 `2` 張 `ancient_prism` 地貌卡。

---

## 4. 明確不在範圍內（Out of Scope）

- 不改動 `tinker`／`prism_weaver`／`sculptor` 的核心規則與藍寶石預設行為。
- 不新增第二種新地形 Tile（一律複用 `ancient_prism`）。
- 不新增任何即時戰鬥手動轉鏡操作（純 `PREP` 策略）。
- 未經人類核准不執行 `--update-snapshots`。

---

## 5. 實作切分（PR 軟上限 ≤ 600 行正式碼）

| 子任務 | 範圍 | 預估正式碼增刪 |
| :--- | :--- | :---: |
| **PR-A（Core + Data）** | 替換 `SchoolId`、`schools.ts`、`castHexRayChain`、`ROTATE_PRISM` 指令、`prismDirs` 存檔／不變量、`S2R-L01..L05`、`s2e_prism_lens_observatory`、清除 `mirror` 核心殘留與舊斷言對齊 | `~350–450` 行 |
| **PR-B（Render + Touch UI）** | Canvas2D／PixiJS 繪製稜鏡朝向箭頭與多段折光預覽、桌面點擊旋轉與手機兩段式確認（`touch-preview.ts`／`action-panel.ts`） | `~200–350` 行 |
| **PR-C（Bot + Balance + Docs）** | `tests/bots/strategies/prism-lens.ts` 取代 `mirror.ts`、`N=200` A0 驗證（目標 `60%–80%`、0 崩潰／0 軟鎖）、更新 `spire-2-pillars.md` 與 `handoff` | 測試＋文件為主 |

---

## 6. 驗收標準（Definition of Done）

1. **單元測試** `tests/unit/spire-school-prism-lens.test.ts`：
   - 覆蓋 `prism_lens` 起手套件、章節獎勵、`ROTATE_PRISM` 合法性與免費旋轉。
   - 覆蓋 `castHexRayChain` 偏折方向、射程重置、逐段 `+25%`、穿透友塔但撞牆停止、閉環防無窮迴圈、單敵 `maxHitsPerEnemy` 上限。
   - 覆蓋非藍主體塔 `0.75×` 代價、跨色插槽無懲罰。
   - 覆蓋 `S2R-L01..L05` 全數實戰接線與 `s2e_prism_lens_observatory` 雙選項。
   - 覆蓋 `LORD_TO_SCHOOL['mirror'] === 'prism_lens'` 與存檔往返確定性（bit-exact hash）。
   - 覆蓋跨學派隔離（`tinker`／`prism_weaver` 的藍光束維持單段、遇友塔停止）。
2. **全專案驗證**：
   - `npm run verify:l1`、`npm run test:unit` 全綠（不得刪除或 `.skip` 既有測試）。
   - `run-balance.ts --spire2 --school=prism_lens --runs=200 --seed=42 --monkey=0` 0 崩潰／0 不變量違規／0 軟鎖，勝率落於健康區間（`60%–80%` 目標，對齊 `tinker`/`prism_weaver`/`sculptor`）。
   - **PR-B** 觸及 UI／渲染／輸入時，L5 需涵蓋 `tests/visual/mobile-responsive.spec.ts`。
3. **待人類確認事項**：
   - 預設允許 `prism_lens` 藍光束**穿透友軍塔**（仍撞牆停），是否 OK？
   - 預設單敵單發最多吃 **3 段**（`S2R-L02` → 5 段），是否 OK？
   - PR-A 是否可同步直接移除舊 `mirror` 專屬測試檔並改以 `prism_lens` 測試取代，或保留舊 `mirror` 相容註記？
