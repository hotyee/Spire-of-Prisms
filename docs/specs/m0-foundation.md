# Feature Spec: Track B — M0 骨架與自動化防護網（Foundation & Guardrails）

- **里程碑**：`M0（骨架與防護網）`
- **狀態**：**待 Gate 2 核准**
- **前置依據**：`AGENTS.md`、`docs/03-tech-spec-and-architecture.md`、`docs/adr/001-engine-and-track-b-architecture.md`

---

## 1. 目標與嚴格範圍邊界

### 本次要做（In-Scope）
在不改變任何既定玩法與數值手感的前提下，將 Track A 原型升級為符合 Track B 4 條鐵律的正式工程骨架，並落地 **L1–L4 自動化驗證金字塔與 CI 管線**（L5 Playwright 截圖排入 M1）。

### 明確不做（Non-Goals — 嚴禁偷渡）
- ❌ 不改動任何既有數值平衡、怪物血量、寶石傷害或合成規則（行為必須與 Track A 基線 `44a694d` 等價）。
- ❌ 不新增 Map 3、新規則核心、新遺物、局外天賦或主選單（排入 M1 / M2）。
- ❌ 不在 M0 導入 PixiJS v8 美術替換或 Electron 打包（M0 只建立 `GameRenderer` 與 `PlatformAdapter` 介面接縫）。
- ❌ 不在 M0 安裝 Playwright 瀏覽器與截圖基線（排入 M1）。

---

## 2. 具體架構變更清單

### 2.1 資料驅動層（`src/data/`）
將現有 `src/core/data.ts` 內的硬編碼平衡資料抽離為純文字 JSON 並以 **Zod** 驗證：
- `src/data/gems.json`：5 色寶石形狀、效率係數 `E`、基礎傷害/攻速/射程（T1–T7）、元素效果數值表。
- `src/data/rule-cores.json`：12 個規則核心定義。
- `src/data/relics.json`：8 個遺物定義。
- `src/data/enemies.json`：怪物原型與 Boss 參數。
- `src/data/maps.json`：Map 1 / Map 2 地形模板、檢查點、天然岩與波次配置。
- `src/data/economy.json`：抽池 Lv.1–6 機率與費用、拆牆/重骰/置換/核心換裝費用、共用 HP 設定。
- `src/data/schema.ts`：Zod Schema 驗證與 `GAME_CONFIG` 唯讀匯出（`src/core/data.ts` 改為薄 re-export 層或逐步替換）。

### 2.2 模組化 Headless Core（`src/core/`）
將 2,015 行的 `src/core/simulation.ts` 按職責拆分，維持既有公開 API 相容性：
- `src/core/types.ts`：補上 `tick: number` 與純資料 `DomainEvent` / `ReplayLog` 型別。
- `src/core/commands.ts`：定義 `GameCommand` 聯合型別與 `dispatchCommand(state, cmd): boolean`，讓 UI 與 AI Bot 走完全相同的指令入口。
- `src/core/hash.ts`：`canonicalSerialize(state)` 與 `hashState(state)`（排除純視覺/音效暫態陣列，回傳穩定 Hex 雜湊）。
- `src/core/invariants.ts`：`assertInvariants(state)` 檢查全部 5 類不變量（有限數、合法區間、塔格一致性、路徑連通性、無幽靈敵人與重複規則核）。
- `src/core/state.ts`：`createInitialState()`、`serializeState()`、`deserializeState()`。
- `src/core/build.ts`：五選一、點石成寶、拆牆、通用 2/3/4/5 合成與方案 A 超載、鑲嵌、規則核心裝備/卸下、抽池升級/重骰/置換。
- `src/core/combat.ts`：鎖敵優先序、5 色六角攻擊形狀、元素狀態、T7+2 五晶稜鏡化、傷害與擊殺結算、覆蓋範圍預覽。
- `src/core/waves.ts`：波次生成、怪物尋路/穿牆幽靈全障礙扣血、過波與跨圖切換。
- `src/core/simulation.ts`：統一入口 `stepSimulation(state, dt, commands?)` 並 re-export 公開函式，同時對 `main.ts` 維持清晰介面。

### 2.3 渲染與平台接縫（`src/render/` & `src/platform/`）
- `src/render/renderer.ts`：定義 `GameRenderer` 介面（`render(state, uiState)`、`dispose()`）。
- `src/render/canvas2d.ts`：搬移現有 `src/render.ts` 為 `Canvas2DRenderer` 實作。
- `src/platform/types.ts` + `src/platform/web.ts`：建立 `PlatformAdapter` 介面與瀏覽器 `localStorage` 實作（為 M1 存檔與 M4 Electron Steam 預留）。
- `src/main.ts`：所有玩家操作改經由 `dispatchCommand(state, cmd)` 派發；於 `?testMode=1` 預留最小 `window.__GAME_DRIVER__` 鉤子（`getStateHash()`, `stepFrames(n)`）。

---

## 3. 自動化防護網（L1–L4）與 CI 驗收標準

| 層級 | 新增工具與檔案 | 驗收門檻（必須全綠） |
| :--- | :--- | :--- |
| **L1 靜態與邊界** | `eslint.config.mjs`（ESLint 9 + `@typescript-eslint`）<br>`npm run verify:l1` | 1. `tsc --noEmit` 0 errors<br>2. ESLint 對 `src/core/**` 嚴格禁止 `window`、`document`、`localStorage`、`Math.random`、`Date.now`、`performance.now` 與 `src/render`/`src/ui`/`src/audio`/`src/platform` 匯入<br>3. `vite build` 產出乾淨 `dist/index.html`（Cloudflare Pages 相容） |
| **L2 單元與不變量** | 導入 **Vitest**（`tests/unit/*.test.ts`）<br>`npm run test:unit` | 1. 既有 9 項核心玩法測試全數遷移並通過（含點石成寶、10G 拆牆、T1–T7、穿牆幽靈、方案 A 超載）<br>2. **Zod Schema 測試**：所有 `src/data/*.json` 驗證通過，且故意餵入非法欄位會報錯<br>3. **不變量測試**：完整戰鬥迴圈每 Tick `assertInvariants(state)` 0 違規<br>4. **存檔往返測試（Bit-exact）**：中途 `serializeState → deserializeState` 再跑 120 ticks，`hashState` 與未中斷組 100% 相同<br>5. **重播確定性測試**：同一 `(seed, ReplayLog)` 跑兩次，最終 `hashState` 100% 相同 |
| **L3 平衡模擬 CLI** | `tests/sim/run-balance.ts`（`tsx` 執行）<br>`npm run test:balance` | 固定種子連續跑完 `N` 場雙圖 20 波（CI 預設 `--runs=40 --seed=42`，支援 `--runs=1000`），輸出結構化統計（通關率、平均到達波次、平均剩餘 HP、最常死因、0 Crash / 0 不變量錯誤）；M0 先確立健康執行與 0 異常基線（3 圖 30 波嚴格勝率門檻於 M2 啟用） |
| **L4 AI 自動試玩 Bot** | `tests/bots/run-bots.ts`<br>`npm run test:bot` | 1. **Fuzz Monkey Bot**：固定種子連續 20 場隨機合法/非法 `GameCommand` 轟炸，**0 未捕獲例外、0 不變量違規**<br>2. **Heuristic Playtest Bot**：固定種子跑 10 場正常遊玩（自動 5 選 1 蓋迷宮、優先合成/鑲嵌、裝規則核、打完波次與過圖），驗證 **0 軟鎖（Softlock Detector）** 且能正常推進至結局（Victory 或 Game Over） |
| **GitHub Actions CI** | 更新 `.github/workflows/ci.yml` | PR / push 自動執行 `verify:l1` → `test:unit` → `test:balance` → `test:bot`，總耗時 `< 2 分鐘` |

---

## 4. 實作任務切分（交給 `03-implementer` 逐步執行）

1. **Step 1（工具鏈與邊界守門）**：安裝 `zod`、`vitest`、`tsx`、`eslint`、`typescript-eslint`；建立 `eslint.config.mjs` 與 `package.json` 腳本（`verify:l1`、`test:unit`、`test:balance`、`test:bot`）。
2. **Step 2（資料驅動抽離）**：建立 `src/data/*.json` 與 `src/data/schema.ts`，確保數值與基線 `44a694d` 逐位元等價。
3. **Step 3（Core 模組拆分與 Command/Hash/Invariants）**：拆出 `commands.ts`、`hash.ts`、`invariants.ts`、`state.ts`、`build.ts`、`combat.ts`、`waves.ts`，讓 `simulation.ts` 成為薄整合出口。
4. **Step 4（渲染/平台接縫與 `main.ts` 對接）**：遷移 `render.ts → render/canvas2d.ts`（實作 `GameRenderer`），新增 `platform/`，將 `main.ts` 改為派發 `GameCommand` 並掛載 `?testMode=1` 測試鉤子。
5. **Step 5（L2 Vitest 套件）**：遷移 9 項測試並新增 Schema、不變量、存檔往返與重播確定性測試，移除舊 `tests/core.test.mjs`。
6. **Step 6（L3 平衡模擬與 L4 Monkey/Heuristic Bot）**：實作 `tests/sim/run-balance.ts` 與 `tests/bots/run-bots.ts`。
7. **Step 7（CI 升級與收尾）**：更新 `.github/workflows/ci.yml`，本地全跑 L1–L4 全綠，更新交接檔，開 PR 進入 **Gate 4（Independent QA 新上下文審查）**。

---

## 5. Gate 2 核准紀錄

- **狀態**：`[x] 核准進入實作` / `[ ] 需修改`
- **核准人**：創意總監 / 製作人（2026-12-09，PR #7 合併）
