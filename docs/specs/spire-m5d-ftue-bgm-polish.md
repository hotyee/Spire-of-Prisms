# Gate 2 Spec：`Spire M5-D — 新手引導（FTUE）、色盲符號輔助、Act 動態 BGM 與星盤擴張演出`

- **狀態**：已核准（2026-12-19，人類 Gate 2 核准）
- **所屬里程碑**：Spire M5-D（商業賣相與首局留存打磨，建議切為 **M5-D1** 與 **M5-D2** 兩個小 PR）
- **QA 風險分級**：**輕量 QA**（僅觸及 `src/ui/**`、`src/audio.ts`、`src/platform/storage.ts`、`src/style.css`、`src/main.ts` 與文件；不動 `src/core/**` 與 `src/data/**`）
- **對應分支**：`feat/spire-m5d-ftue-bgm-polish`（M5-D1）／`feat/spire-m5d2-bgm-and-expansion-fx`（M5-D2）

---

## 1. 為什麼現在做

目前《稜鏡尖塔》的核心玩法與平衡（`CONFIG_HASH 3e4b4752`，A0 勝率 `50.0%`，五色極差 `9.76%`）與資料驅動架構（`spire.json`）都已就緒，但距離成熟上市仍缺首局留存與商業質感：
1. **新手引導（FTUE）空白**：新玩家一次面對路線圖、五選一建塔／鑲嵌、地貌手牌、石板與中繼點，前 3 層缺乏漸進式提示與速查百科。
2. **色盲無障礙輔助空白**：五色寶石高度仰賴顏色辨識，需提供不影響既有畫面的可選幾何符號標記。
3. **BGM 缺少章節層次**：`src/audio.ts` 已有 `title / build / combat / boss` 適應性合成 BGM，但尚未隨 **Act 1 → Act 2 → Act 3** 變化音高與氛圍。
4. **星盤外環擴張缺少儀式感**：Act 1→2（`11×9 → 13×11`）與 Act 2→3（`13×11 → 15×13`）解封時缺乏明確的視覺演出與橫幅提示。

---

## 2. 範圍

### 切片 M5-D1（新手引導 FTUE ＋ 色盲符號輔助）
1. **非侵入式漸進引導（`src/ui/ftue-guide.ts`）**：
   - 於 Spire 首局前 3 層（`totalFloorsCleared < 3`）顯示可關閉的精簡頂部／側邊「引導提示卡」，隨玩家階段自動切換：
     - **Step 1（`SPIRE_MAP` 第 0 層）**：挑選第 1 層路線（可預覽敵軍與獎勵）。
     - **Step 2（`PLACE_5`）**：放滿 5 顆候選珠拉長路徑，五選一建塔或鑲嵌。
     - **Step 3（`PREP`）**：檢視塔與發動戰鬥（可調整 `1x / 2x / 4x` 或暫停）。
     - **Step 4（拿到首張地貌卡／石板／中繼點時）**：提示點擊「地貌手牌」即時預覽並塑形星盤。
   - 支援「**略過引導**」與「**不再顯示**」（記錄於 `UserSettings.tutorialDismissed`），也可於設定 Modal 重新開啟。
2. **色盲幾何符號輔助（`UserSettings.colorblindMode`）**：
   - 設定 Modal 新增「🎨 色盲符號輔助」開關（預設關閉，向後相容舊存檔）。
   - 開啟時，在 UI（五選一候選卡、塔檢視器、寶石背包、通關殿堂主力色標籤）與 `body[data-colorblind="1"]` 樣式統一附加五色專屬幾何符號（例：紅 `▲`、藍 `◆`、黃 `●`、綠 `■`、紫 `✦`），確保無須依賴色覺也能一眼辨識。
3. **單元測試（`tests/unit/spire-m5d1-ftue-and-settings.test.ts`）**：
   - 驗證 `tutorialDismissed` 與 `colorblindMode` 預設值、持久化與舊存檔向下相容。
   - 驗證 FTUE 步驟判定函式覆蓋全部 4 個狀態與關閉狀態。

### 切片 M5-D2（Act 1–3 動態 BGM ＋ 星盤擴張演出）
1. **Act 1–3 BGM 章節氛圍（`src/audio.ts` + `src/main.ts`）**：
   - 在現有 `SoundEngine` 新增 `setBgmAct(act: 1 | 2 | 3)`：以微調移調／音階明暗（Act 1 標準 D Dorian、Act 2 +2 半音緊湊、Act 3 -2 半音史詩深沉）呈現三章氣氛差異，不增加任何外部音檔體積。
2. **星盤外環擴張演出（`src/ui/spire-map.ts` / `src/main.ts` / `src/style.css`）**：
   - 當偵測到 `state.spire.act` 從 `1 → 2` 或 `2 → 3` 擴張時，顯示 2.5 秒不擋操作的星輝橫幅（`🌌 星盤外環解封！11×9 → 13×11` / `13×11 → 15×13`）與柔和光環脈動動畫，並觸發 `awakening` 音效。

### 範圍外（Out of Scope）
- **不動 `src/core/**`、`src/data/**` 與 `CONFIG_HASH`**（維持 `3e4b4752`）。
- 不引入大型外部 MP3/OGG BGM 音檔（保持 1.25 MB 單檔輕量優勢）。
- 不做 i18n 翻譯（留待 M6）。
- 不強迫覆寫 L5 黃金截圖基線（所有新增元素預設不破壞既有截圖）。

---

## 3. 驗收條件

- [ ] **（L1）** `npm run verify:l1` 通過（0 型別／Lint／建置錯誤）。
- [ ] **（L2）** `npm run test:unit` 全數通過（含新增 FTUE 與色盲設定測試）。
- [ ] **（L5）** CI `visual`（桌面與手機響應式測試）全綠，確保提示卡與擴張橫幅無遮擋、無水平溢位。
- [ ] **（正式碼行數）** M5-D1 與 M5-D2 各自 `src/**` 增刪 ≤ 600 行。
- [ ] **（Gate 5 人類重點）**：
  1. 開新局檢查前 3 層 FTUE 引導是否清楚易讀且可隨時略過。
  2. 開啟設定「色盲符號輔助」確認五色辨識度；打完 Act 1 Boss 感受 Act 2 BGM 變化與擴張橫幅。

---

## 4. 風險與回滾

- **是否變動 `CONFIG_HASH`**：否（維持 `3e4b4752`）。
- **是否影響存檔相容性**：否（`UserSettings` 新欄位皆有預設值 fallback）。
- **回滾方式**：D1、D2 獨立 PR，可分別安全回滾。
