# 新增學派／角色標準流程指南（Adding a New School Playbook）

> 適用於 **Spire of Prisms / 稜鏡尖塔** 未來新增或替換登塔學派（`SchoolId`）。
> 目標：**零死格遺物／事件、零不變量遺漏、桌面與手機雙端可玩、舊版測試 100% 相容**。

---

## 1. 設計規格先行（Gate 2）

在動任何程式碼前，先以一頁輕量 Spec（`docs/specs/<school-id>.md`）鎖定以下 6 件事：
1. **唯一核心差異（一句話）**：遮住名稱，玩家在前 2 關內就能立刻感受到它跟其他學派像不同的遊戲。
2. **明確代價（Tradeoff）**：避免變成無腦上位替代（例如：`mirror` 本體傷略降、`sculptor` 無寶石塔）。
3. **起手套件**：開局是否額外給地貌／中繼點／石板／特殊旗標（以及 `spire2Mode` 與否的差異）。
4. **5 件專屬遺物**（`S2R-<X>01..05`）：每件都要能直接咬合該學派核心規則，**禁止泛用空殼**。
5. **1 個專屬高光事件**（`s2e_<name>`）：對應學派在奇遇池享 `3×` 權重，兩個選項都必須有感。
6. **雙態石板相容性**：若該學派禁用塔或某類功能（如 `sculptor` 禁用純塔石板），明確列出 `sculptorAllowed` 等過濾規則。

---

## 2. 程式碼改動清單（由核心到外層）

### Step A — 型別與註冊表
1. [`src/core/types.ts`](../../src/core/types.ts)
   - 在 `SchoolId` union 新增（或標記取代）新 ID。
   - 若需要新狀態欄位，必須為**純 JSON 可序列化**型別（禁止 `Map` / `Set` / class），並以可選欄位（`foo?: ...`）加入 `GameState` 或 `SpireRunState` 以確保舊存檔相容。
2. [`src/core/schools.ts`](../../src/core/schools.ts)
   - 在 `SCHOOL_IDS`、`LEGACY_LORD_TO_SCHOOL` 與 `SCHOOL_DEFS` 補齊名稱、圖示、代表色（`accent`）、`shortRule`、`tradeoff`、`description`。
   - 實作該學派的純函式規則 helper（如 `apply<School>RunStartKit`、`get<School>...`）。

### Step B — 資料驅動內容（Zod 驗證）
1. [`src/data/spire-v2-relics.json`](../../src/data/spire-v2-relics.json) ＋ [`src/data/spire-v2-schema.ts`](../../src/data/spire-v2-schema.ts)
   - 新增 5 件 `pool: "school"`, `schoolId: "<new-id>"` 遺物；Schema 同步接受新 `schoolId`。
2. [`src/data/spire-v2-events.json`](../../src/data/spire-v2-events.json)
   - 新增 1 個 `pool: "school"`, `schoolId: "<new-id>"` 專屬奇遇事件。
3. [`src/core/spire2-events.ts`](../../src/core/spire2-events.ts)
   - 在 `resolveSpire2EventChoice()` 補上該事件的兩個選項結算邏輯。
4. [`src/core/spire2-school-relics.ts`](../../src/core/spire2-school-relics.ts)
   - 補齊 5 件專屬遺物的純函式 helper，並在實戰呼叫點接線（見 Step C）。

### Step C — 核心迴圈接線
逐項確認以下勾選點（若該學派不影響可註明「無需變動」）：
- [`src/core/spire.ts`](../../src/core/spire.ts)：
  - `createSpireRunState()`：呼叫起手套件。
  - `selectSpireNode()`：開戰抽牌數／特殊開場彈窗。
  - `expandSpireBoardToAct()`：跨章節獎勵。
  - `handleSpireWaveClear()`：波次通關觸發。
- [`src/core/build.ts`](../../src/core/build.ts)：
  - `confirmBuildTower()` / `rerollCandidates()` / `demolishWall()` / 鑲嵌上限（`getTowerMaxElementSockets(tower, state)`）。
- [`src/core/combat.ts`](../../src/core/combat.ts) & [`src/core/waves.ts`](../../src/core/waves.ts)：
  - 傷害倍率、擊殺觸發、踏格／轉向／中繼點／跨地形反應。
- [`src/core/terraform.ts`](../../src/core/terraform.ts)：
  - 雙態石板過濾、覆蓋牆體／虛影牆時的清理邏輯。
- [`src/core/invariants.ts`](../../src/core/invariants.ts)：
  - 針對新狀態欄位加上一致性不變量（防止孤兒參考、越界、軟鎖）。

### Step D — 渲染與雙端 UI
1. **標題頁與學派展示卡**：[`src/ui/screens.ts`](../../src/ui/screens.ts)（直接讀取 `SCHOOL_DEFS`，通常自動生效；若改排版需檢查桌面與手機）。
2. **雙渲染器視覺識別**：[`src/render/pixi-renderer.ts`](../../src/render/pixi-renderer.ts) 與 [`src/render/canvas2d.ts`](../../src/render/canvas2d.ts)（確保無 WebGL 時備援也能辨識該學派特色，如鏡軸線、鑲嵌混色光暈）。
3. **手機觸控（必查！）**：[`src/ui/touch-preview.ts`](../../src/ui/touch-preview.ts) 與 [`src/ui/action-panel.ts`](../../src/ui/action-panel.ts) — **任何新 `interaction.mode` 都必須同時實作桌面點擊（`board-actions.ts`）與手機兩段式確認（`touch-preview.ts`）**。

### Step E — 自動化 Bot 與量化平衡
1. [`tests/bots/heuristic-driver.ts`](../../tests/bots/heuristic-driver.ts)：教導 Bot 使用該學派的新指令／特殊決策（含 Fuzz Monkey）。
2. [`tests/sim/run-balance.ts`](../../tests/sim/run-balance.ts)：在 `--school=` 參數解析加入新 `SchoolId`。
3. 執行實測基準（建議先跑 `N=20` 看是否 0 崩潰／0 違規／0 軟鎖，再決定數值調校）：
   ```bash
   npx tsx tests/sim/run-balance.ts --spire2 --school=<new-id> --runs=20 --seed=42 --monkey=0
   ```

---

## 3. 交付前驗收清單（Definition of Done）

- [ ] 新增單元測試 `tests/unit/spire-school-<new-id>.test.ts`（涵蓋核心規則、5 遺物、專屬事件、跨學派隔離、存檔往返確定性）。
- [ ] `npm run verify:l1` 通過（`tsc` + `eslint` + `vite build` + `verify-dist`）。
- [ ] `npm run test:unit` 全綠（**不得刪除或 `.skip` 既有測試**）。
- [ ] `run-balance.ts --spire2 --school=<new-id> --runs=20` **0 崩潰 / 0 不變量違規 / 0 軟鎖**。
- [ ] 若為替換既有學派：確認舊存檔／種子碼透過 `LEGACY_LORD_TO_SCHOOL` 可安全對應，不會在 UI 或 `renderInventory()` 拋出 `undefined` 例外。
- [ ] PR 描述標註 **QA 風險分級：完整 QA**，並執行 `npm run handoff` 與更新 `docs/handoff/milestone-tracker.md`。
