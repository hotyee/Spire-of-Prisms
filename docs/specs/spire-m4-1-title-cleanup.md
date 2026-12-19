# 插單輕量 Spec：`Spire M4.1 — 主選單與設定 UI 清理（移除舊版 12 關卡，換上 Spire 領主與 Ascension 選擇）`

- **狀態**：已核准（2026-12-19，人類於對話中明確核准）
- **插入位置**：在 `Spire M4` 之後、`Spire M5-B` 之前；是否延後原定里程碑：否
- **QA 風險分級**：**輕量 QA**（僅觸及 UI／樣式／Playwright E2E，不動 `src/core/**`、`src/data/**` 與存檔結構）

## 1. 為什麼現在做
目前開啟網頁版主選單仍會看到舊 Hex Gem TD 遺留的「第一章：晶脈遠征（Stage 1–7）」、「第二章：星界禁域（Stage 8–12）」、「經典關卡模式」按鈕與「全部關卡開放」設定，造成玩家混淆。本插單將主選單與設定徹底聚焦於 **Spire of Prisms**，補上開局 100% 開放的 **4 位領主選擇**與 **Ascension 0–10 難度選擇**。

## 2. 範圍
- **範圍內**：
  1. `src/ui/screens.ts`：
     - 移除主選單的第一章／第二章 12 關選擇器（`#stage-selector`、`#stage-selector-ch2`）、`#btn-title-new`（經典關卡模式）、星數膠囊（`#title-stars-pill`）與「全部關卡開放」徽章。
     - 改為主選單呈現 **Spire 4 位領主選擇卡片**（100% 開放）與 **Ascension 0–10 進階難度選擇**（開局 100% 開放，符合無農度定案）。
     - 修正「繼續上次進度」按鈕文案，當 `savedRun.spire` 存在時正確顯示 `稜鏡尖塔 Act X · Y/27 層`。
     - 主選單底部統計改為聚焦稜鏡尖塔（總局數、登頂通關數、擊殺／合成／鑲嵌），標題徽章更新為 `Spire`。
     - 設定 Modal 移除舊版「全部關卡開放（Stage 1–12）」項目（底層 `UserSettings.unlockAllStages` 欄位保留向後相容，不破壞存檔）。
  2. `src/main.ts`：
     - 串接領主與 Ascension 選擇回調，寫入 `metaProgression.selectedLordId` / `selectedAscension` 並立即重繪主選單。
     - 同步確保 `buildRunConfigFromMeta()` 使用使用者選擇的 `selectedLordId` 與 `selectedAscension`。
  3. `src/style.css`：新增領主卡片格線與 Ascension 0–10 選擇列的桌面／手機響應式樣式。
  4. `tests/visual/vertical-slice.spec.ts` 與 `tests/visual/mobile-responsive.spec.ts`（經人類核准更新）：將舊 `#btn-title-new` 與舊 12 關 E2E 改為測試 Spire 主選單（4 領主、Ascension 0–10、Hall of Fame、無舊關卡殘留）與 Spire 開局流程。
- **範圍外（明確不做）**：
  - 不刪除 `src/data/maps.json` 或 `src/core/meta.ts` 內的舊地圖資料（保留供既有 L2 單元測試相容）。
  - 不調整任何數值平衡或 `CONFIG_HASH`。

## 3. 規則與數值
- Spire 開局 100% 開放：4 位領主與 Ascension 0–10 皆無需農度即可直接選擇。
- 不變動 `src/data/*.json`。

## 4. 驗收條件
- [ ] （L1）`npm run verify:l1` 通過（0 型別／Lint／建置錯誤）。
- [ ] （L2）`npm run test:unit` 全數通過。
- [ ] （L5）`tests/visual/vertical-slice.spec.ts` 與 `tests/visual/mobile-responsive.spec.ts` 於 CI 全數通過（含桌面與手機無水平溢位）。
- [ ] 人類試玩重點（Gate 5）：
  1. 打開網頁主選單確認完全看不到第一章／第二章 12 關卡與經典模式按鈕。
  2. 切換 4 位領主與 Ascension 0–10 後啟動 Spire 局，確認開局效果與分享碼正確對應。

## 5. 切片規劃
- 預估正式程式碼增刪：約 160–220 行（遠低於 600 行軟上限），單一 PR 完成。

## 6. 風險與回滾
- 是否變動 `CONFIG_HASH`：否（`90db0ebc`）。
- 是否影響存檔相容性：否（`UserSettings` 與 `MetaProgression` 欄位保持向後相容）。
