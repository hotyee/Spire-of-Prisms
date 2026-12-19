# Gate 2 Spec：`Spire M5-B — 熟練級 Bot、中繼點上限 3、地貌稀缺化與 A0 平衡校準`

- **狀態**：已核准（2026-12-19，人類 Gate 2 核准）
- **所屬里程碑**：Spire M5-B（切片為 **M5-B1** 與 **M5-B2** 兩個獨立 PR）
- **QA 風險分級**：**完整 QA**（觸及 `src/core/**` 與 `src/data/*.json`、`CONFIG_HASH`）
- **切片分支**：`feat/spire-m5b1-bot-and-cp-cap`（B1）／`feat/spire-m5b2-balance-lock`（B2）

---

## 1. 為什麼現在做

Spire M5-A 首次 200 場 A0 平衡模擬顯示：一個**連覺醒、開槽、鎖珠都不會做的「新手級 Bot」**就能打出 **88.5% 勝率、均餘血 14.49、Act 2/3 到達率 99%+**，且紫塔勝率 **100%**（五色極差 **17.14%**）。此外，場均 20.4 張地貌卡與無上限中繼點（出現 4 個中繼點、195 格超長路徑）讓前期缺乏張力、後期 Boss 戰拖沓。本里程碑透過兩階段把遊戲拉回「挑戰但公平、短而猛、每張地貌卡都值得思考」的甜點區。

---

## 2. 範圍

### 切片 M5-B1（Bot 升級 ＋ 中繼點上限 3）
1. **中繼點數量上限（`src/core/terraform.ts`、`src/core/spire.ts`、`src/core/invariants.ts`）**：
   - 定義常數 `MAX_SPIRE_CHECKPOINTS = 3`。
   - 當場上中繼點已達 3 個時：
     - `canPlaceTerraformCard` 拒絕再放置第 4 個 `checkpoint`。
     - 戰鬥獎勵、祭壇三選一與事件／黑市再產生 `checkpoint` 獎勵時，自動轉化為 **「1 張隨機祭壇石板 ＋ +45G」**（避免玩家拿到無法使用的廢卡）。
   - 於 `invariants.ts` 新增檢查：`state.spire` 模式下 `state.map.checkpoints.length <= MAX_SPIRE_CHECKPOINTS`。
   - 新增 L2 單元測試覆蓋上限攔截與溢出轉化。
2. **Heuristic Bot 升級為「熟練玩家級」（`tests/bots/heuristic-driver.ts`）**：
   - 新增 **多色煉晶覺醒（`AWAKEN_TOWER`）**：偵測塔已滿足覺醒配方時主動覺醒。
   - 新增 **專精深化（`MASTER_AWAKENING`）**：資源足夠且塔符合條件時主動升至 Mastery Lv.2。
   - 新增 **第 4 槽擴充（`EXPAND_TOWER_SLOT`）**：T4+ 主力塔金幣充裕時開啟第 4 槽。
   - 新增 **鎖珠重骰（`TOGGLE_CANDIDATE_LOCK`）**：遇到高階主色／可合成胚珠但其他候選不佳時，鎖定後再使用重骰。
   - 新增 **基礎目標模式最佳化（`SET_TOWER_TARGETING`）**：對狙擊型紫塔／覺醒塔設定 `elite` 或 `strongest`。
   - 保持 `CONFIG_HASH` 在 M5-B1 不變，先產出「熟練級 Bot ＋ 中繼點上限 3」的新基線報表作為 M5-B2 調參依據。

### 切片 M5-B2（數值平衡校準 ＋ `--strict` 門檻）
1. **維持純空白外環**：Act 1→2、Act 2→3 外環擴張維持純空白，讓玩家 100% 自由雕塑（不自動生成地標）。
2. **地貌手牌稀缺化（不設手牌上限）**：
   - 下調普通戰鬥節點獎勵池中 `terrain` / `slate` 的權重（保留祭壇與菁英／黑市為主要高價值來源），讓每輪地貌與石板取得更有份量。
3. **Act 1–3 難度曲線與五色平衡**：
   - 依 M5-B1 熟練 Bot 200 場報表，調校 `src/core/spire.ts` 的 `buildSpireWaveDef`（`baseHp`、`1.19` 指數底數、菁英倍率）與必要之 `src/data/gems.json` 紫塔數值（以及 `src/core/data.ts` 相關平衡參數）。
   - 目標（熟練 Bot，A0，N=200）：
     - **A0 勝率**：**`45%–60%`**
     - **勝利均餘血**：**`5.0–9.0 HP`**
     - **Monkey 勝率**：**`< 3%`**
     - **五色極差**：**`≤ 12%`**
     - **Act 1–2 出現真實淘汰與掉血**（非全部擠在 `A3-F9`）
4. **多領主 × 高 Ascension 檢核報表**：
   - 手動跑 4 位領主 × `A0 / A5 / A10` 矩陣記錄於 `current-state.md` 作為驗證。
5. **恢復 Spire A0 `--strict` 平衡門檻＋鎖定新 `CONFIG_HASH`**：
   - 更新 `tests/sim/run-balance.ts` 的 Spire `--strict` 斷言門檻，並於 `milestone-tracker.md` 與 `current-state.md` 鎖定新 `CONFIG_HASH`。

### 範圍外（Out of Scope）
- 不設地貌手牌上限（明確維持無上限，靠掉落稀缺化調整）。
- 不在 Act 2 / Act 3 外環擴張時自動生成地標（維持純空白外環）。
- 不修改 UI、美術、音效或手機響應式樣式（L5 截圖基線不動）。
- 不搬移 `SPIRE_EVENTS` / `RUNIC_SLATE_META` 到 JSON（留待 M5-C）。

---

## 3. 驗收條件

### M5-B1
- [ ] **（L1）** `npm run verify:l1` 通過。
- [ ] **（L2）** `npm run test:unit` 全數通過（含中繼點上限 3 與獎勵轉化單元測試）。
- [ ] **（L4）** `npm run test:bot` 通過（Fuzz 0 崩潰／0 不變量違規；熟練 Bot 0 軟鎖，且報表顯示實際觸發覺醒／開槽／鎖珠次數 > 0）。
- [ ] **（L3）** 產出 M5-B1 新基線報表（N=200，`CONFIG_HASH` 仍為 `90db0ebc`）。
- [ ] **（正式碼行數）** `src/**/*.ts` 增刪 ≤ 600 行。

### M5-B2
- [ ] **（L1）** `npm run verify:l1` 通過。
- [ ] **（L2）** `npm run test:unit` 全數通過。
- [ ] **（L3）** `npm run test:balance -- --strict`（N=200，Spire A0）全數通過：勝率 `45%–60%`、均餘血 `5–9`、Monkey `< 3%`、五色極差 `≤ 12%`。
- [ ] **（L4）** `npm run test:bot` 0 崩潰、0 軟鎖。
- [ ] **（Handoff）** 新 `CONFIG_HASH` 記錄於 `current-state.md` 與 `milestone-tracker.md`，並附 4 領主 × A0/A5/A10 矩陣摘要。

---

## 4. 風險與回滾

- **是否變動 `CONFIG_HASH`**：M5-B1 **否**；M5-B2 **是**（需重鎖平衡並記錄）。
- **存檔相容性**：既有無盡／舊存檔若超過 3 個中繼點不強行刪除，但 Spire 新局嚴格受限於 3 個。
- **回滾方式**：B1、B2 各自獨立 PR，可分別安全回滾。
