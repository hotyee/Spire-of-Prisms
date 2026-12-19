# Gate 2 Spec：`Spire M5-C — 資料驅動化（Spire 內容抽離 JSON）與文件／設定瘦身`

- **狀態**：已核准（2026-12-19，人類 Gate 2 核准）
- **所屬里程碑**：Spire M5-C（零行為變更重構，為 M5-D 新手引導與 M6 i18n 鋪路）
- **QA 風險分級**：**完整 QA**（觸及 `src/core/**` 與 `src/data/**`）
- **對應分支**：`feat/spire-m5c-data-driven-cleanup`

---

## 1. 為什麼現在做

目前 Spire 的核心內容 metadata 仍寫死在 TypeScript：
- `src/core/terraform.ts` 內的 `RUNIC_SLATE_META`（8 種地表法則石板）、`CHECKPOINT_AFFIX_META`（5 種中繼點詞綴）與 `terrainDefs`（7 種地形雕塑卡）。
- `src/core/spire-events.ts` 內的 10 個星界事件標題／描述／選項文案（`SPIRE_EVENTS`）。
- `docs/art/asset-manifest.yaml` 仍停留在舊專案 `Hex Gem TD`（M3、`5c15e49b`）。

將這些靜態設定與文案抽離至 `src/data/spire.json` 並經 Zod 驗證，能：
1. 完全符合 Track B「數值與內容資料驅動」鐵律（`AGENTS.md §4.3`）。
2. 為後續 **M6 i18n 多語系**（繁中／簡中／英／日）建立單一文案來源。
3. 讓後續調整石板／地形卡／事件文案不再需要修改核心邏輯檔。

---

## 2. 範圍

### 範圍內（In Scope）
1. **新增 `src/data/spire.json`**：
   - 收納 `runicSlates`（8 種石板 metadata）、`checkpointAffixes`（5 種詞綴 metadata）、`terrainCards`（7 種地形雕塑卡名稱／徽章／描述／次數）與 `events`（10 個事件的 icon／title／description／choice labels & details）。
   - 事件的條件函式（`canSelect`）與效果函式（`apply`）保留於 `src/core/spire-events.ts`，僅以 `eventId` + `choiceIndex` 對應 JSON 中的文案資料。
2. **Zod Schema 驗證與匯出（`src/data/spire-schema.ts` + `src/core/data.ts`）**：
   - 以獨立 `spire-schema.ts` 驗證 `src/data/spire.json`（避免撐大已 933 行的 `src/data/schema.ts`）。
   - 由 `src/core/terraform.ts` 與 `src/core/spire-events.ts` 改為讀取驗證後的 JSON 資料，**維持 100% 既有匯出介面與執行行為不變**。
3. **文件與資產清單同步**：
   - 更新 `docs/art/asset-manifest.yaml` 至 **Spire of Prisms**（現行渲染器、圖集 `enemies-atlas.webp` 與 `CONFIG_HASH 3e4b4752`）。
4. **單元測試（`tests/unit/spire-m5c-data-schema.test.ts`）**：
   - 驗證 `spire.json` 完整通過 Zod Schema。
   - 驗證 8 種石板、5 種中繼點詞綴、7 種地形雕塑卡與 10 個星界事件 ID 完全對應，且所有文字欄位非空。

### 範圍外（Out of Scope）
- **零數值與玩法變更**：不改任何戰鬥、掉落、血量或經濟數值（`CONFIG_HASH` 維持 `3e4b4752` 不變）。
- **暫不刪除 `src/data/maps.json`**：仍有既有 L2 測試與 `--mode=legacy` 相容用途，待確認不再需要 legacy 模式後再單獨移除。
- **不做 i18n 翻譯或 UI 視覺重設**：留待 M5-D / M6。
- **不大規模重構 `combat.ts` / `pixi-renderer.ts`**：避免引入無關回歸風險。

---

## 3. 驗收條件

- [ ] **（L1）** `npm run verify:l1` 通過（0 型別／Lint／建置錯誤）。
- [ ] **（L2）** `npm run test:unit` 全數通過（含新增 `spire-m5c-data-schema.test.ts`）。
- [ ] **（L3）** `npm run test:balance:strict` 維持通過（`CONFIG_HASH` 維持 `3e4b4752`，勝率 `50.0%` 不變）。
- [ ] **（L4）** `npm run test:bot` 維持 0 崩潰、0 軟鎖。
- [ ] **（正式碼行數）** `src/**/*.ts` 增刪 ≤ 600 行（JSON 不計入軟上限）。

---

## 4. 風險與回滾

- **是否變動 `CONFIG_HASH`**：否（維持 `3e4b4752`，純結構與文案抽離）。
- **是否影響存檔相容性**：否。
- **回滾方式**：還原單一 PR 即可。
