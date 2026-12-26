# Spec（插單）：Spire 2.0 尖塔無盡模式與通關殿堂極限紀錄

- **里程碑列**：`Spire M7.x`（路線一 — 選項 A）
- **狀態**：草案（依人類指示「先 A 再 B」，待核准實作）
- **QA 風險分級**：**完整 QA**（觸及 `src/core/`、`src/data/`、`src/platform/storage.ts` 序列化）
- **依據**：[`docs/adr/003-power-fantasy-identity.md`](../adr/003-power-fantasy-identity.md)

## 1. 目標
給「造出 297 格神迷宮、16 遺物白光稜鏡陣」通關 Act 3 的玩家一個**沒有天花板的測試舞台**，並把這些高光紀錄永久留在通關殿堂（Hall of Fame）。

## 2. 範圍內（In Scope）
1. **Spire 2.0 無盡模式（沿用既有 `ENTER_ENDLESS_MODE` / `state.endlessMode` 接縫）**
   - Act 3 Boss（第 21 層）`VICTORY` 結算畫面新增「**繼續無盡挑戰（∞）**」按鈕。
   - 保留玩家現有 `r=7` 擴張星盤、所有塔、石板、中繼點與遺物。
   - 進場給予獎勵金幣與修復（重用 `ECONOMY.endless` 設定，必要時補資料驅動欄位）：
     - 層數接續 **`22, 23, 24...`**（`endlessFloor = wave - 21`）。
     - **以 Act 3 Boss/Wave 基準做確定性指數成長**（取代舊版硬寫 `16800`/`88000` 基於 Map 3 W10 的血量——對 Spire 2.0 `362k` Boss 來說太低！）。
     - 每 **3 層**（`24, 27, 30...`）輪替一位加強版章節 Boss（含詞綴與護衛），保留 Boss 漏怪即死規則；非 Boss 層輪替高壓混編軍團（含 `PHASER`/`UNSTOPPABLE`/`CHANTER`/`PRISM_SHELL`）。
     - 每次通關無盡層提供 **抽牌＋金幣＋（Boss 層）遺物／黑市補給**，讓破格構築繼續進化。
     - **敗北（`DEFEAT`）時正常結算並寫入通關殿堂**（標記為「已通關主線・止步無盡第 X 層」）。
2. **通關殿堂極限紀錄（Hall of Fame Records）**
   - `HallOfFameEntrySchema` 向後相容新增可選欄位（舊存檔不壞）：
     - `endlessFloorCleared?: number`（0 表示未進入或未過無盡第 1 層）
     - `maxPathLen?: number`（通關／結算時星盤路徑長）
     - `totalDamage?: number`（全塔累計傷害總和）
     - `leaks?: number`（整場總漏怪數，用來認出「無傷完美登頂」）
   - 殿堂 UI 頂部新增精簡**極限紀錄徽章列**（純數字＋圖示，遵守零文字極簡原則）：
     - ♾ 最高無盡層數
     - 🌀 最長迷宮格數
     - 💥 最高總傷害
     - ✨ 最少遺物登頂（僅計算 `victory === true`）
   - 單筆紀錄卡片保留「重玩同 Seed」與「複製戰報」，若有進入無盡層則顯示 `∞ +X`。
3. **確定性與不變量**
   - 全程透過 `SeededRNG` 與 `GameCommand`（`ENTER_ENDLESS_MODE`）驅動，無 DOM／`Math.random()`。
   - 存檔讀寫與 JSON 往返維持 Bit-exact。

## 3. 範圍外（Out of Scope）
- 不修改主線 Act 1–3（1–21 層）的任何平衡數值。
- 不實作線上全球排行榜（僅本機 `PlatformAdapter` 存檔，可匯出戰報分享）。
- 不調整 6 大流派數值（留給 **選項 B** 獨立 PR）。

## 4. 驗收標準
1. Act 3 通關後點擊「無盡挑戰」可無縫進入第 22 層，原有塔／石板／遺物／`297` 格迷宮完整保留。
2. 第 22 層總血量嚴格高於 Act 3 普通尾波（不再套用舊版 Map 3 的 `16.8k`），第 24 層出現輪替無盡 Boss。
3. 舊版 `HallOfFameEntry` JSON（無新欄位）能安全通過 `HallOfFameEntrySchema.safeParse`。
4. 無盡模式戰敗後，殿堂能正確記錄 `endlessFloorCleared`、`maxPathLen`、`totalDamage`、`leaks` 與「極限紀錄」頂列。
5. L1、L2（新增無盡＋殿堂單元測試）、L4 Bot 通過；CI L5 通過（若有 UI 截圖變動再確認基線）。

## 5. PR 切分預估
- **PR-A1（核心）**：Spire 2.0 `enterEndlessMode` 與 `getSpireEndlessWaveDef`（資料驅動參數於 `spire.json` / `economy.json`）＋ 單元測試。
- **PR-A2（存檔與 UI）**：`HallOfFameEntry` 擴充、結算頁「繼續無盡」按鈕、殿堂極限紀錄頂列與卡片徽章 ＋ E2E 確認。
