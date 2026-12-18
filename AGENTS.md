# AGENTS.md — Hex Gem TD / 稜鏡迷宮（Track B 正式期）

> **給 Coding Agent（Antigravity / Claude Code / Cursor 等）**：
> 每次開始新任務前，**必讀本檔與 `docs/handoff/current-state.md`**。未經人類明確核准，嚴禁違反以下鐵律。

---

## 1. 專案基本資訊

- **遊戲名稱**：Hex Gem TD — 稜鏡迷宮（`hex-gem-td`）
- **目標平台與類型**：Steam（PC / Steam Deck）+ Web Demo（Cloudflare Pages / itch.io，**含手機網頁版直向/橫向觸控**，見 `docs/adr/002-mobile-web-platform.md`）— 六邊形網格肉鴿迷宮塔防（Hex-Grid Roguelite Maze TD）
- **引擎與技術棧**：TypeScript 5.7+（`strict: true`）+ Vite 6 + Headless Core + DOM HUD；渲染層 M0–M2 維持 Canvas2D 灰盒，M3 升級 **PixiJS v8（WebGL2/WebGPU）**；發行層 M4/M5 採 **Electron + `steamworks.js`** 打包 Steam（見 `docs/adr/001-engine-and-track-b-architecture.md`）
- **目前軌道（Track）**：`Track B: 規格驅動正式期（Production Track）`
- **目前里程碑**：`M3 完成（含插單 M3.5 玩法 2.0 與 M3.6 手機觸控 2.0，main f246566）；下一步 M4 Beta Gate 2 規格`（即時事實以 `docs/handoff/current-state.md` 為準）

---

## 2. 核心設計定案摘要（不可違背的玩法共識）

1. **六邊形平舖＋可控迷宮石牆**：
   - 基礎石牆無機關效果，但允許「**點石成寶**」（五選一候選格可直接落在既有石牆上）與規劃階段「**10G 拆牆**」（不可拆天然岩石或戰鬥中拆牆）。
   - 所有空間深度來自「怪物拓撲規則」（直線加速衝鋒、穿牆幽靈過檢查點且穿過石牆/塔/天然岩均受 12% 最大生命真傷、跨牆光環）與「六角群攻幾何」（跨牆爆破 vs 遇牆停止的 60° 貫穿 vs 跨牆連鎖 vs 瓶頸毒池）。
2. **設計 1.5（雙重用途五選一鑲嵌融合＋跨圖規則核心＋方案 A 超載）**：
   - 徹底廢除固定 A+B+C 傳說合成表。
   - 五選一每回合可擇一「**落地成塔（1 留 4 變牆）**」或「**鑲嵌進場上既有塔（5 格全變石牆＋同色專精）**」。
   - **通用同輪合成階梯**：同色同階 `2 → +1`、`3 → +2`、`4 → +3`、`5 → +4`。
   - **階級與超載溢出（方案 A）**：寶石階級上限 `T7 創世`（T5–T7 開 3 元素槽）；超過 T7 轉為 `overcharge`（基礎傷害 × `2^overcharge`）：
     - `4×T5 → T7 ★超載+1`：基礎傷害 ×2 + 解鎖**第 2 個規則核心插槽**。
     - `5×T5 → T7 ★超載+2`：基礎傷害 ×4 + 雙規則核心插槽 + **五晶稜鏡化**（每次命中自動觸發全 5 種基礎元素狀態）。
   - 載體採用公開「鑲嵌效率係數 `E`」防堵群攻壓倒單體。
3. **單輪多短圖消耗戰**：3 張圖 × 每圖 10 波（約 25 分鐘），全輪共用 20 HP，首波雙抽；過圖清空迷宮與塔，完整帶走規則核心背包＋遺物＋抽池等級。
4. **純策略零手速＋軟性弱點**：禁止閃避 Miss、完全免疫、對空限定與反隱門票；戰鬥支援暫停與 `1x / 2x / 4x` 加速。

---

## 3. Track B 工作流紀律

1. **Spec 先行（Gate 2）**：任何新功能或重大修改必須先有經人類核准的 `docs/specs/<feature>.md`，不得憑空加功能或順手重構無關模組。
2. **角色隔離（Gate 4）**：扮演實作工程師（`prompts/03-implementer.md`）時，不可自行宣告獨立 QA 通過；QA 審查（`prompts/04-independent-qa.md`）必須於全新上下文執行。
3. **Greybox First**：在 M3 進入資產替換與 PixiJS 升級前，所有新實體一律維持清晰幾何佔位，嚴禁提早磨美術。
4. **Git 分支紀律**：所有變更走 feature branch + Pull Request，CI 全綠且經人類確認後才合併 `main`。
5. **插單路徑（Mid-Milestone Insert）**：里程碑進行中臨時想到的新功能，不可直接叫 Agent 實作；必須先以 `docs/specs/_template-insert.md` 寫成一頁輕量 Spec（目標、範圍內/外、驗收、風險等級），經人類核准後，**同一個 PR** 同步在 `docs/handoff/milestone-tracker.md` 登記為 `Mx.y` 插單列。
6. **PR 軟上限**：每個 PR 的「正式程式碼」（`src/**/*.ts`、`src/**/*.css`、`index.html`；不含測試、截圖、`src/data/*.json` 與文件）建議 **≤ 600 行增刪**。預估超過時，必須先在 Spec 內切成 `-A / -B / -C` 子任務，各自獨立 PR。
7. **QA 風險分級（Gate 4）**：
   - **完整 QA**：diff 觸及 `src/core/**`、`src/data/**`、存檔格式（`src/platform/**` 序列化）或 `tests/**` 既有斷言 → 執行 `prompts/04-independent-qa.md` 全部 5 大紅線（含紅隊攻擊測試）。
   - **輕量 QA**：僅觸及 UI / 渲染 / 音效 / 樣式 / 文件 → 只審 diff、Spec 符合度、防作弊稽核與 CI 結果，不強制撰寫攻擊測試。
8. **人類試玩（Gate 5）**：人類於本機 `git checkout <branch> && npm run dev` 試玩，依 QA 報告列出的 2–3 個重點核可後合併。

---

## 4. 架構鐵律（Track B 強制生效）

1. **邏輯與渲染分離（Headless Core）**：
   - `src/core/` 嚴禁匯入或存取任何 DOM、Canvas、PixiJS、Audio、Electron 或 Steamworks API。
   - 渲染與 UI 層只能「唯讀 `GameState` 與消費 `DomainEvent`」，並透過標準 `Command` 派發改動狀態。
2. **確定性模擬（Determinism）**：
   - 嚴禁在 `src/core/` 使用 `Math.random()`、`Date.now()`、`performance.now()` 或未注入種子的隨機源。
   - 一律透過狀態內可序列化的 `SeededRNG` 與固定步長 `step(state, FIXED_DT, commands)` 推進。
   - 必須維持可 JSON 序列化、`hashState(state)` 確定性與存檔往返 Bit-exact。
3. **數值資料驅動（Data-Driven Config）**：
   - 所有寶石、規則核心、遺物、怪物、地圖與經濟參數必須存放在 `src/data/*.json` 並經 Zod Schema 驗證，禁止寫死在核心程式碼中。
4. **檔案即記憶（Single Source of Truth）**：
   - 重大架構取捨記錄於 `docs/adr/`；每次實作結束必須更新 `docs/handoff/current-state.md` 與 `docs/handoff/milestone-tracker.md`。

---

## 5. 驗證與防作弊鐵律（Anti-Gaming Rules）

- **完成任務的唯一定義**：所有受影響層級的驗證指令均實際執行並通過（附上真實輸出摘要）。
- **嚴禁作弊**：絕對禁止為了讓 CI 變綠而：
  - 刪除、註解或 `.skip` 既有測試與不變量斷言；
  - 擅自放寬 L3 數值平衡門檻或 L5 視覺誤差容忍度；
  - 未經人類明確核准即執行 `--update-snapshots` 覆寫 Golden Baselines。

---

## 6. 標準驗證指令（M0 落地後生效）

```bash
# L1: 型別檢查、ESLint 邊界守門與 Vite 正式建置
npm run verify:l1        # tsc --noEmit && eslint . && vite build

# L2: Vitest 單元測試、每 Tick 不變量、存檔往返與重播確定性
npm run test:unit

# L3: Headless 蒙地卡羅平衡模擬（PR CI 200 場；鎖定平衡時手動執行 `npm run test:balance:1000`）
npm run test:balance

# L4: AI 自動試玩 Bot（Fuzz Monkey + Heuristic Playtest + 防軟鎖）
npm run test:bot

# L5: Playwright 無頭截圖視覺回歸比對（M1 啟用；嚴禁自行更新基線）
npm run test:visual
```

### 6.1 分層驗證節奏（省 Token 守則）

| 時機 | 指令 | 說明 |
| :--- | :--- | :--- |
| **開發內循環**（每次修改後） | `npm run verify:quick` | 增量型別檢查 + 快取 ESLint + 只跑與改動檔案相關的 Vitest。**禁止**在內循環重跑 L3/L4/L5。 |
| **收尾一次**（開 PR 前） | `npm run verify:smart` | 依 `git diff origin/main` 自動選層：觸及 `src/core/**` 或 `src/data/**` → L1–L4；觸及 UI/渲染/樣式 → L1 + L2 +（若本機可用）L5；僅文件 → 只跑 lint。 |
| **CI**（PR 與 main） | GitHub Actions | 權威裁判；L3/L4 僅在 core/data/tests/sim 變動時執行，L5 僅在 UI/渲染/截圖變動時執行。 |

- 失敗時才讀取完整輸出；成功時只回報一行摘要（例如 `L2 66/66 ✅`）。
- 同一錯誤修 2 次仍失敗時，停止盲修，先回報人類並附上最小失敗訊息。
- 手機網頁版為正式平台：觸及 UI/樣式/輸入的 PR，L5 必須同時涵蓋 `tests/visual/mobile-responsive.spec.ts`。

---

## 7. Web / TypeScript 引擎專屬禁忌

- 禁止在 `src/core/` 中出現 `window`、`document`、`performance.now()`、`Date.now()`、`Math.random()`、`localStorage` 或任何渲染/音訊庫 import（由 ESLint `no-restricted-imports` 與 `no-restricted-globals` 強制攔截）。
- 禁止在 `GameState` 存入不可 JSON 序列化的物件（如 `Map`、`Set`、類別實例、閉包函式）。
- 所有 `src/data/*.json` 讀取時必須經過 `src/data/schema.ts`（Zod）驗證。
- Playwright（L5）禁止使用 `waitForTimeout()` 等待動畫，一律透過 `?testMode=1` 的確定性 `window.__GAME_DRIVER__.stepFrames(n)` 推進。
- 平台相關 API（存檔、Steam 成就、Steam Cloud）必須經由 `src/platform/PlatformAdapter.ts` 抽象介面呼叫，確保 Web Demo 與 Electron Steam 共用同一核心。

---

## 8. 文件地圖

- `docs/01-pitch-and-prototype.md` — Track A 驗證紀錄與 Gate 1（Fun Gate）通過決議
- `docs/02-gdd.md` — 精簡活 GDD（設計支柱、全域循環、規模邊界）
- `docs/03-tech-spec-and-architecture.md` — Track B 技術規格、模組邊界、Command/Replay/Invariants 與 Steam 抽象
- `docs/04-balance-and-tuning.md` — 數值公式、寶石/核心/遺物/波次表與 L3 模擬門檻
- `docs/adr/` — 架構決策紀錄（ADR）
- `docs/specs/` — 各里程碑與 Feature Spec（Gate 2 審查標的）；`_template-insert.md` 為插單輕量 Spec 模板
- `docs/handoff/current-state.md` — 動態現況快照（上半部「事實區」由 `npm run handoff` 自動產生，下半部「下一步／已知風險」人工撰寫）
- `docs/handoff/milestone-tracker.md` — M0–M5 里程碑進度總表（含 `Mx.y` 插單列）
- `prompts/` — 5 大 AI 協作角色提示詞模板

> **必讀範圍（省 Token）**：每次任務固定只讀 `AGENTS.md` + `docs/handoff/current-state.md` + 本次 Spec。`docs/02`–`04` 與其他 Spec **僅在任務需要時按章節查閱**（例如動數值才讀 `04-balance-and-tuning.md` 對應段落），不要整份載入。

---

## 9. 任務結束收尾儀式（Closing Ritual）

在宣告任何實作任務完成前，必須完成：
1. 執行一次 `npm run verify:smart`（依改動範圍自動選層），附上每層一行的真實輸出摘要；失敗才附完整錯誤段落。
2. 執行 `npm run handoff` 重新產生 `current-state.md` 事實區，並手動更新「下一步／已知風險」與 `docs/handoff/milestone-tracker.md`。
3. 若有新增重要架構決定，補上 `docs/adr/NNN-<topic>.md`。
4. 提交乾淨分支與 PR（PR 描述註明 QA 風險分級：完整／輕量），待 GitHub Actions CI 全綠後，提醒人類開啟新上下文執行 `prompts/04-independent-qa.md` 進行獨立審查（Gate 4）。
