# Gate 2 Spec：`Spire M5-A — Spire L4 Bot 防軟鎖壓測與 L3 平衡模擬改造`

- **狀態**：已核准（2026-12-19，人類 Gate 2 核准）
- **所屬里程碑**：Spire M5 切片 A（前置防護網，優先於 M4 殘項與 M5-B 數值平衡調校）
- **QA 風險分級**：**完整 QA**（觸及 `src/core/invariants.ts` 及潛在 `src/core/**` P0 軟鎖修復）
- **對應分支**：`feat/spire-m5a-bot-and-sim`

---

## 1. 為什麼現在做

目前 [tests/bots/](../../tests/bots/)（L4）與 [tests/sim/](../../tests/sim/)（L3）完全沒有覆蓋 Spire 模式，仍在跑繼承自舊版 Hex Gem TD 的單圖 15 波流程。Spire 核心賣點（3 Act × 9 層 DAG、星盤 11×9 → 13×11 → 15×13 動態擴張、地貌雕塑卡／8 種石板／詞綴中繼點、10 個星界事件與黑市）尚未經過 Fuzz 抗壓、防軟鎖與 200 場模擬檢驗。在進入數值平衡調校（M5-B）與補齊 M4 殘項前，必須先建立 Spire 專屬的自動化防護網。

---

## 2. 範圍

### 範圍內（In Scope）
1. **預設模式切換**：`npm run test:bot`（L4）與 `npm run test:balance`（L3）預設改跑 **Spire 模式**（`createSpireRunState`）；舊版單圖模式保留為 `--mode=legacy` 備用參數。
2. **Spire 核心不變量（`src/core/invariants.ts`）**：
   - 當 `state.spire` 存在時，驗證 Act（1/2/3）與星盤有效邊界（`11×9` / `13×11` / `15×13`）完全一致。
   - 驗證星盤擴張前後既有塔、石牆、特殊地形、石板與中繼點不遺失且全部位於有效格內。
   - 驗證 `Start → Checkpoints（依序）→ Goal` 始終存在可通行路徑，且沒有中繼點重複或越界。
   - 驗證 Spire 節點狀態機合法性（`phase === 'SPIRE_MAP'` 時若未勝利／失敗且無待解非戰鬥視窗，必有可選節點或合法進程；已造訪節點不重複；待解事件／祭壇／營火／黑市狀態與 `phase` 一致）。
3. **L4 Fuzz Monkey 改造（`tests/bots/run-bots.ts`）**：
   - 覆蓋全部 6 種 Spire 指令：`SELECT_SPIRE_NODE`、`RESOLVE_SPIRE_CAMPFIRE`、`PICK_SPIRE_SHRINE_CARD`、`RESOLVE_SPIRE_EVENT`、`LEAVE_SPIRE_SHOP`、`APPLY_TERRAFORM_CARD`。
   - 刻意混入非法輸入：不存在的 `nodeId`／`cardUid`、負數／`NaN`／越界的 `choiceIndex` 與 `insertIndex`、星盤外或未解封外環的越界座標、錯誤 phase 派發指令。
   - 每步執行 `assertInvariants(state)`，確保 0 崩潰、0 不變量違規。
4. **Spire Heuristic Bot（`tests/bots/heuristic-driver.ts`）**：
   - 複用既有迷宮建置、五選一、合成、鑲嵌、覺醒、遺物與目標模式邏輯。
   - 新增 Spire「基準完整玩家」決策：
     - **DAG 選路**：綜合評估剩餘血量與節點類型（低血優先營火／避菁英，健康時兼顧祭壇、黑市、事件與菁英）。
     - **非戰鬥節點**：營火低血回血／高血升池或強化；祭壇優先挑高價值地貌或石板；星界事件避開會致死的扣血選項；黑市在金幣充足時購買遺物／地貌卡／石板並離開。
     - **地貌手牌（Terraform Hand）**：於安全時機嘗試鋪設地形雕塑卡、路徑／祭壇石板與 ★ 詞綴中繼點（挑選合法且高價值格位，不堵死路徑）。
   - 嚴格監控單局步數與狀態轉移，確保 0 軟鎖（`softlocks === 0`）。
5. **L3 Spire 平衡報表（`tests/sim/run-balance.ts`）**：
   - 維持報表模式（不啟用 `--strict` 勝率卡關），但改為輸出 Spire 專屬遙測指標：
     - `mode: "spire"`、總場數、27 層通關率（勝率）、均餘血
     - Act 1 / Act 2 / Act 3 到達率與 Boss 擊破率
     - 各 `Act-Floor`（如 `A1-F9`、`A2-F5`）死亡分布
     - 平均地貌卡使用數、石板鋪設數、中繼點數、事件／黑市／營火造訪統計
     - 0 崩潰、0 軟鎖、0 不變量違規為硬性通過條件
6. **P0 核心 Bug 修復授權**：若新防護網立刻抓出 `src/core/**` 中的 P0 崩潰、軟鎖或不變量違規，允許於本 PR 一併修復（前提是不違反 600 行正式程式碼軟上限；若修正量過大則拆成獨立修復 PR）。

### 範圍外（Out of Scope）
- 不調整遊戲數值平衡（不改 `src/data/*.json` 數值、不啟用 Spire `--strict` 勝率門檻，留待 M5-B）。
- 不實作 M4 殘項（Seed 分享碼、歷史通關殿堂）。
- 不修改 UI、渲染層或視覺截圖基線（L5）。

---

## 3. 規則與實作細節

- **不變量補充**（`src/core/invariants.ts`）：新增 `assertSpireInvariants(state)` 並於 `assertInvariants(state)` 中呼叫；純唯讀檢查，不改變模擬確定性。
- **擴張前後快照驗證**（L2 + L4）：在 Bot 監測到 `act` 推進（1→2、2→3）時，比對擴張前後既有塔 ID、座標、地形與石板完全保留。
- **CLI 參數相容**：
  - `npm run test:bot` → 預設 `--mode=spire`；支援 `--mode=legacy`
  - `npm run test:balance` → 預設 `--mode=spire`；支援 `--mode=legacy`
- **不改動 `src/data/*.json`**：`CONFIG_HASH` 維持 `90db0ebc` 不變。

---

## 4. 驗收條件

- [ ] **（L1）** `npm run verify:l1` 通過（`tsc --noEmit` + `eslint` + `vite build` + dist check，0 錯誤）。
- [ ] **（L2）** `npm run test:unit` 全數通過（含新增的 Spire 不變量單元測試，覆蓋非法 Spire 狀態攔截與擴張保留驗證）。
- [ ] **（L4）** `npm run test:bot`（預設 Spire 模式）通過：Fuzz Monkey 20 場（涵蓋全部 6 種 Spire 指令與非法輸入）0 崩潰、0 不變量違規；Heuristic Bot 10 場 0 軟鎖，且能實際觸發 Act 擴張、地貌卡鋪設與非戰鬥節點。
- [ ] **（L3）** `npm run test:balance`（預設 Spire 模式，N=200）完整跑完並輸出 Spire 遙測報表（含 Act 1/2/3 到達率、Act-Floor 死亡分布、地貌/事件統計），0 崩潰、0 軟鎖；`--mode=legacy` 仍可正常執行。
- [ ] **（正式程式碼行數）** `src/**/*.ts` 增刪行數 ≤ 600 行（測試檔 `tests/**` 不計入軟上限）。
- [ ] **（Gate 5 人類重點）**：
  1. 檢視 L3 Spire 200 場報表中的 Act 1/2/3 到達率與死亡分布，作為後續 M5-B 數值調校依據。
  2. 確認本 PR 若有順手修復 P0 核心 Bug，是否符合預期行為。

---

## 5. 切片規劃

- **預估正式程式碼（`src/**/*.ts`）增刪**：約 100–250 行（`src/core/invariants.ts`＋潛在 P0 軟鎖修復），遠低於 600 行上限；主要程式碼在 `tests/bots/**`、`tests/sim/**` 與 `tests/unit/**`。
- 若壓測暴露超過 300 行的核心架構修復，立即停手並拆出 `fix/spire-p0-softlocks` 前置 PR。

---

## 6. 風險與回滾

- **是否變動 `CONFIG_HASH`**：否（維持 `90db0ebc`）。
- **是否影響存檔相容性**：否。
- **CI 執行時間風險**：Spire 27 層單局比舊版 15 波長，L3（N=200）在 CI 的耗時需實測確認維持在合理範圍（目標 < 2 分鐘，已有 worker 平行化）。
- **回滾方式**：還原單一 PR 即可，不影響任何存檔或資料檔。
