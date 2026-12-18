# 插單輕量 Spec：`M3.11 — 無盡模式（Endless Mode）`

- **狀態**：已核准（2026-12-16，人類核准）
- **插入位置**：在 `M3.10` 之後、`M3.12`（美術精裝升級）與 `M4` 之前
- **QA 風險分級**：**完整 QA**（觸及 `src/core/**`、`src/data/economy.json`、存檔與 Meta 紀錄，須跑 L1–L5＋獨立 Gate 4 複審；不影響本篇 30 波平衡）

## 1. 為什麼現在做
通關 Map 3 Wave 10 最終 Boss 後原本直接結束整局，玩家成型的覺醒塔、超載塔與長迷宮沒有機會驗證極限強度。加入通關後無縫接續的無盡模式，可大幅提升終局爽感與重玩價值，並自然串接後續 Steam 成就。

## 2. 範圍
- **範圍內**：
  - Map 3 Wave 10 通關進入 `VICTORY` 時，本篇星塵獎勵與難度解鎖立即安全入帳；勝利結算視窗新增 **「♾️ 繼續挑戰無盡模式」** 按鈕。
  - 觸發 `ENTER_ENDLESS_MODE` 指令後，完整保留目前 Map 3 的迷宮、塔、規則核心與遺物，進入 `endlessMode = true`、從 **Wave 11（無盡第 1 波）** 接續遊玩，並給予入場整備補給（`+60G`、`+4 HP` 上限不超過 `maxHp`）。
  - 實作確定性無盡波次生成器 `getWaveDefForState(state, waveNumber)`／`getEndlessWaveDef(waveNumber)`：
    - 每波維持「5 選 1 抽珠／鑲嵌 → 備戰 → 戰鬥」節奏；血量隨無盡波數指數成長、護甲緩升，輪換高壓混編組合（衝鋒／重甲／穿牆幽靈／分裂／光環使者）。
    - 每 5 波（W15、W20、W25…）為**無盡 Boss 波**（輪流派出三隻 Boss＋菁英護衛），擊破後開啟獎勵草稿（規則核心／遺物／稜鏡商行）讓構築持續突破極限。
  - HUD 波次欄在無盡模式顯示 `♾️ 無盡 W11`（含未來 3 波動態預告）；戰敗結算顯示「無盡止步於第 X 波」與破紀錄標記，且不會重複發放本篇星塵。
  - `MetaProgression` 新增向後相容的 `highestEndlessWave` 紀錄，顯示於主選單與結算視窗。
- **範圍外（明確不做）**：
  - 不新增獨立於主線外的「直接從無盡開局」入口（須先通關本篇 Map 3）。
  - 不做線上排行榜（留待 M4 Steamworks 整合）。

## 3. 規則與數值
- 寫入 `src/data/economy.json`（並納入 Zod Schema 與 `CONFIG_HASH`）：
  - `endless.hpGrowthPerWave = 1.24`
  - `endless.armorPerWave = 3`
  - `endless.entryGoldBonus = 60`
  - `endless.entryHealAmount = 4`
  - `endless.bossInterval = 5`
- 存檔相容性：舊局內存檔缺 `endlessMode` 時預設 `false`；舊 Meta 存檔缺 `highestEndlessWave` 時預設 `0`。

## 4. 驗收條件
- [ ] （L2）單元測試覆蓋：僅 `VICTORY` 可進入無盡、保留現有迷宮與塔、Wave 11+ 波次確定性生成與指數成長、每 5 波 Boss 波觸發獎勵草稿、無盡存檔／讀檔與 Replay 確定性、無盡戰敗不重複發放本篇星塵但更新 `highestEndlessWave`、舊存檔相容。
- [ ] （L3／L4）本篇 Map 1–3（30 波）平衡不受影響，新 `CONFIG_HASH` 通過 `N=200 --strict` 18/18 全綠與 L4 Fuzz/Bot。
- [ ] （L5）Playwright E2E 驗證通關後點擊「繼續挑戰無盡模式」→ HUD 切換 `♾️ 無盡` → 通過 Wave 11 → 戰敗結算顯示無盡紀錄且跨重整保留（桌面＋手機零錯誤）。
- [ ] 人類試玩重點（Gate 5）：
  1. 通關後點進無盡模式的節奏與波次強度遞增曲線是否過癮。
  2. HUD 波次預告與無盡結算資訊是否清楚。

## 5. 切片規劃（均 ≤ 600 行正式碼）
- **單一 PR（M3.11）**：預估正式碼約 `260–360` 行（`economy.json`、`schema.ts`、`types.ts`、`waves.ts`、`commands.ts`、`state.ts`、`save.ts`、`invariants.ts`、`meta.ts`、`run-modals.ts`、`main.ts`、`screens.ts` + 單元與 E2E 測試）。

## 6. 風險與回滾
- **是否變動 `CONFIG_HASH`**：**是**（新增 `economy.json` 的 `endless` 參數區塊），本篇 30 波邏輯零改動，重跑 L3 驗證 18/18 全綠。
- **是否影響存檔相容性**：**否**（`endlessMode` 與 `highestEndlessWave` 皆採缺省向後相容）。
