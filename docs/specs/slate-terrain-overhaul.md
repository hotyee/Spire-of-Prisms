# 插單輕量 Spec：`Spire — 石板 × 地形 × 刻紋師大重構`

- **狀態**：已核准（2026-12-24，人類核准 R1＋大重構藍圖）
- **插入位置**：緊接 PR #143（中繼點來源鎖定）之後；是否延後原定里程碑：否
- **QA 風險分級**：完整（觸及 `src/core/**`、`src/data/spire.json`、`tests/**`）

## 1. 為什麼現在做

PR #141 完成統一七色寶石異常系統後，原本的路徑石板／地形出現三重重複（易傷／緩速／中毒各自出現 3 次）且缺乏破甲與異常乘算定位；同時 4 條跨地形百分比真傷反應對玩家幾乎隱形、CD 不一致且未接軌燃燒，二階融合地形效果也只套用在刻紋師。藉本次大重構以 **R1 方案** 收斂為規則 100% 透明、六大流派皆一致、且刻紋師與寶石流派各有鮮明構築深度的系統。

## 2. 範圍

- **範圍內**：
  1. **移除 4 條隱形跨地形反應**（`resolveTerrainReaction`：`cryo_shatter` / `thermal_shock` / `venom_flare` / `astral_chain`）。
  2. **統一地形與二階融合地形（全 6 流派適用）**：
     - `lava`：持續火傷（2.5%/s maxHp，Boss 1%/s）＋踏入施加燃燒與易傷 +25%。
     - `magma_core`（熔岩＋熔岩）：1.5× 火傷、1.5× 強燃燒（4s）、強易傷 4s（+30%）。
     - `mire`：持續緩速 25%（不雙重減速）＋踏入疊 1 層劇毒。
     - `stasis_bog`（泥沼＋泥沼）：緩速 40%（霸體上限 25%）＋2 層劇毒＋延長既有異常 +1s（上限 6s，CD 2.5s）。
     - `steam_vent`（熔岩＋泥沼）：踏入施加易傷 3s 與燃燒 2.5s，並觸發熱震真傷＋1 格 65% 濺射（非刻紋師 CD 2s；刻紋師維持 60% 階梯濺射）。
  3. **路徑石板去重重整**：
     - `slate_vuln`（⚡ 異常共鳴石板）：標記 4s，敵人每帶 1 種異常受擊 +12%（上限 5 種 +60%，乘入 `relicBonus`）。
     - `slate_catalyze`（🔥 異常催化石板）：引爆 40% 剩餘「劇毒＋燃燒」真傷＋1 格 50% 濺射並刷新時間（CD 2.5s）；無異常則疊 2 層劇毒。
     - `slate_shatter`（🔨 破甲石板）：4s 護甲 -40；若已破甲再踏入觸發碎甲真傷（2.5% maxHp，上限 200／Boss 500）。
     - `slate_alchemy`（💰 煉金石板）：維持此格或鄰格擊殺 +4G。
     - `slate_rift_amp`（裂谷倍增石板，刻紋師專屬）：層數上限由 `6 → 8`，每層 +15% 地形傷。
  4. **祭壇石板調整與刻紋師三碑差異化**：
     - `slate_purity`：僅對**純單色塔**生效（所有輔助槽顏色皆等於主塔顏色），防止 T4 白光塔無代價白嫖同色強化。
     - `slate_path_haste`（塔：鄰路 +14% 攻速／刻紋師【脈動碑】：鄰環敵人處於緩速／凍結／停頓時追加 35% 餘震傷）。
     - `slate_echo`（塔：直擊 1 鄰敵折射 35%／刻紋師【擴散碑】：鄰環地貌傷 +25% 並對 1 鄰敵折射 45%）。
     - `slate_axis`（塔：鄰塔／建築 +12% 傷，上限 +36%／刻紋師【樞紐碑】：鄰環每格融合地形或路徑石板提供 +15% 地貌傷，上限 +60%）。
  5. **抽池清理與 Bug 修復**：
     - `ancient_prism` 自非 `prism_lens` 通用地貌抽池移出（對齊 `ember_crucible`／`arc_pylon`），並修復放置 `ancient_prism` 未清理底層 `terrain`/`fusedTerrain`/`slates` 的問題。
     - 自 `TerraformCardKind` 與 `src/data/spire.json` 移除退役的 `chasm` 卡（經典地圖 `TileKind` 保留）。
     - 新增唯讀輔助函式 `previewTerrainFusion` 與 `getSlateDisplayForSchool` 供 PR-2 UI 使用。
- **範圍外（明確不做）**：
  - PR-2：放置預覽融合高亮、流派過濾文案顯示於 HUD／選卡介面。
  - PR-3：Bot 地貌融合擺位升級、六流派 L3 N=200 平衡校準與必要基準更新。
  - 經典模式 `maps.json` 的 `chasm` 地塊。

## 3. 規則與數值

- 文案與卡片定義統一更新於 `src/data/spire.json`（`runicSlates`、`terrainCards` 移除 `chasm`）。
- 核心常數與邏輯：`src/core/spire2-world.ts`、`src/core/terraform.ts`、`src/core/state.ts`、`src/core/combat.ts`、`src/core/schools.ts`、`src/core/waves.ts`、`src/core/invariants.ts`、`src/core/types.ts`。

## 4. 驗收條件

- [ ] （L2）`slate_vuln` 共鳴疊層、`slate_shatter` 破甲＋二次碎甲、`slate_catalyze` 毒燃雙引爆濺射與 CD 全通過。
- [ ] （L2）`slate_purity` 僅對純單色塔生效，混色／白光塔無效。
- [ ] （L2）全流派熔岩／星核岩漿／泥沼／時滯沼澤／蒸汽裂口行為一致且無雙重緩速；`previewTerrainFusion` 零副作用。
- [ ] （L2）刻紋師三碑（脈動／擴散／樞紐）與 `slate_rift_amp` 上限 8 正確運作。
- [ ] （L2）`ancient_prism` 不再出現於非 `prism_lens` 通用地貌抽池，放置時清除殘留 terrain／fusedTerrain／slates。
- [ ] （L1–L4）`npm run verify:smart` 全綠，並記錄六流派 L3 勝率漂移供 PR-3 校準。
- [ ] 人類試玩重點（PR-2 合併後 Gate 5）：鋪設熔岩／泥沼相鄰融合預覽、測試破甲／異常催化石板連攜、以純色 vs 混色塔驗證純度石板。

## 5. 切片規劃

- **PR-1（本 PR）**：Gate 2 Spec＋核心規則重構＋資料＋單元測試（預估正式程式碼 `src/**/*.ts` ≤ 500 行增刪）。
- **PR-2**：融合預覽高亮 UI、流派過濾石板／地形文案與檢視面板提示。
- **PR-3**：Bot 升級（融合擺位＋新石板評分）與六流派 L3 N=200 平衡校準。

## 6. 風險與回滾

- 是否變動 `configHash`：是（`src/data/spire.json` 變更）；PR-3 完成 N=200/N=1,000 嚴格校準後鎖定新 hash。
- 是否影響存檔相容性：否（新增之 `Enemy` 欄位皆為戰鬥中暫存 optional 欄位，無需遷移）。
- 風險：移除 R1 4 條跨地形反應可能使刻紋師或部分流派傷害下降，將於 L3 模擬觀察並在 PR-1/PR-3 回報調整。
