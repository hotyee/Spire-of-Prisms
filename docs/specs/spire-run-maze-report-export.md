# 插單輕量 Spec：一鍵複製戰報與迷宮圖（Run & Maze Report Export）

> **狀態**：人類核准（2026-12-25）
> **對應項目**：平衡溝通與復盤基礎設施（一鍵匯出完整戰報、ASCII 六角迷宮圖與 `[BOARD_JSON]`）
> **QA 風險分級**：**完整 QA**（觸及 `src/core/run-report.ts` 與 `src/platform/storage.ts` 殿堂選填欄位；不變動 `src/data/*.json` 與 `CONFIG_HASH`）

---

## 1. 為什麼現在做

- 玩家實測回報 A10 熔核「三進三出迷宮基本上到不了二進」，需要直接把破關或中途盤面的完整迷宮、塔位、折光形態、石板、遺物與輸出排行貼進對話，方便精準溝通並還原進無頭模擬器重測。

---

## 2. 範圍

### 範圍內
1. **純核心格式化器 `src/core/run-report.ts`**：決定性純文字輸出（零 DOM / 時間 / 隨機），由 `src/core/simulation.ts` 匯出 `formatSpireRunReport(state)`，包含：
   - 總覽（勝敗、學派、A 級、Seed、分享碼、`CONFIG_HASH`、進度、生命、金幣、擊殺／漏怪、合成／鑲嵌、路徑長／折返數／擴張歷史）
   - 遺物清單
   - 防禦塔輸出排行（依 `totalDamage` 降冪、`id` 升冪）
   - 中繼點順序、流派機關（含稜鏡朝向）、石板座標
   - ASCII 六角星盤迷宮圖（`S/G/1-9/R,Y,B,G,P/F,V,A/#/./·`）
   - 單行 `[BOARD_JSON]` 精簡快照，供無頭模擬器還原
2. **通關殿堂自動附存**：`HallOfFameEntry` 新增選填欄位 `schoolId?`、`reportText?`（100% 相容舊存檔），寫入時自動快照並截斷上限 `16000` 字元。
3. **三處一鍵複製按鈕**：
   - 結算畫面（勝利／失守）：`#btn-copy-run-report`
   - 通關殿堂（含 `reportText` 之紀錄）：`[data-hof-report]`，並順帶修正殿堂頭像／名稱優先讀取 `e.schoolId ?? e.lordId`
   - 局內設定彈窗（僅 `screen === 'game'` 時顯示）：`#set-copy-run-report`（不改動主棋盤／HUD DOM，避免影響 L5 黃金截圖）

### 範圍外
- 不改動 `src/data/*.json`、`CONFIG_HASH`（維持 `b8f18716`）、戰鬥數值與 L5 黃金截圖基線。
- 不在本 PR 實作匯入 UI。

---

## 3. 驗收條件

- [ ] （L1）`npm run verify:l1` 全綠。
- [ ] （L2）`npm run test:unit` 全綠；新增 `tests/unit/spire-run-report.test.ts` 驗證決定性輸出、必要區塊、ASCII 地圖、可解析 `[BOARD_JSON]`、殿堂存取往返與舊殿堂相容性。
- [ ] （Gate 5 人類試玩）：結算畫面、殿堂與局內設定皆可一鍵複製並貼上閱讀清晰的戰報與迷宮圖。

---

## 4. 風險與回滾

- 是否變動 `CONFIG_HASH`：**否**（維持 `b8f18716`）。
- 存檔相容性：**100% 向後相容**（`schoolId?` / `reportText?` 皆為選填）。
