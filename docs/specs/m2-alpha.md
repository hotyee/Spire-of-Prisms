# Feature Spec: Track B — M2 Alpha（完整三圖 30 波、內容池、局外成長與千場平衡鎖定）

- **里程碑**：`M2（Alpha：功能與內容核心齊全）`
- **狀態**：**Gate 2 已核准（2026-12-09，進入 M2-A 實作）**
- **前置依據**：`AGENTS.md`、`docs/02-gdd.md`、`docs/03-tech-spec-and-architecture.md`、`docs/04-balance-and-tuning.md`（M1 已於 `5316c08` 通過 Gate 5）

---

## 1. 目標與嚴格範圍邊界

### 本次要做（In-Scope）
完成《稜鏡迷宮（Hex Gem TD）》正式版**完整玩法內容與平衡鎖定（Alpha Content Complete）**：
1. **規則核心 12 → 18 個、遺物 8 → 16 個**（補齊全部設計池，零半成品）。
2. **完整三圖 30 波循環**：新增 **Map 3（15×15 六角、雙檢查點＋天然岩）**、Final Boss **《稜鏡吞噬者（`BOSS_PRISMDEVOURER`）》三階段行為**，以及**跨圖選圖與地形詞條系統**（通關 Map 1 / Map 2 時從 2–3 張變體地圖與詞條中擇一）。
3. **局外成長與進階難度**：新增 **4 位開局領主**、**12 格低上限平滑天賦樹（總純 DPS 增益嚴控 ≤ 15.5%，總增益 ≤ 18%，支援免費重置洗點）**與 **Ascension 1–10** 階梯。
4. **L3 千場平衡模擬與正式調校**：升級 `tests/sim/run-balance.ts` 輸出全套健康指標（通關率、剩餘 HP、Monkey 通關率、5 色極差、單核/遺物上限），實測 **1,000 場（Ascension 0, 0 局外點）** 調校 `src/data/*.json` 達標並於 CI 鎖定 200 場快速門檻。

### 明確不做（Non-Goals — 嚴禁偷渡）
- ❌ 不更換 PixiJS v8、不實作正式美術資產/Shader/音效管線（維持清晰 Canvas2D Greybox，留待 **M3**）。
- ❌ 不實作 Electron 打包、Steamworks 成就/雲端同步、多語系 i18n 或 Web Demo 1 圖裁切版（留待 **M4**）。
- ❌ 不實作無盡模式（Endless）或排行榜（視 M4/M5 餘裕另案立項）。
- ❌ 嚴禁違反核心支柱：禁止固定 A+B+C 合成表、閃避 Miss、完全免疫、怪物拆牆。

---

## 2. 分階段實作切分（3 個獨立可驗證 PR）

為確保每個 PR 範圍可控、Gate 4 獨立 QA 可深度紅隊審查且不混雜變更，M2 拆為 **3 個循序子階段**：

| 子階段 | 範圍焦點 | 既有 L5 黃金截圖影響 | 交付驗收重點 |
| :--- | :--- | :--- | :--- |
| **M2-A** | 內容池齊全：**18 規則核心 + 16 遺物** + 相關新指令 | **零變動**（8/8 原樣通過） | 全 18 核心與 16 遺物單元測試 + Fuzz/Bot 0 Crash |
| **M2-B** | 完整 3 圖 30 波：**Map 3《稜鏡吞噬者》+ 跨圖選圖與地形詞條** | **零變動**（8/8 原樣通過） | 3 圖 30 波完整通關、三階段 Boss、選圖指令與存檔相容 |
| **M2-C** | 局外系統與平衡鎖定：**4 領主 + 12 格天賦樹 + Ascension 1–10 + L3 千場平衡調校** | **需核准更新 `01-title-screen.png`（雙解析度）**＋視需要新增出征/天賦檢視斷言 | 局外持久化、A0–A10 機制測試、L3 1,000 場全指標達標 |

> **⚠️ L5 Golden Baseline 核准聲明**：
> - **M2-A** 與 **M2-B** 不改動任何既有黃金截圖場景像素，嚴禁執行 `--update-snapshots`。
> - **M2-C** 將於標題主選單新增「開局領主 / Ascension 難度選擇」與「🌟 星塵天賦樹」入口，因此 **僅於 M2-C 預先申請核准更新 `01-title-screen.png`（`pc-1280x720` 與 `deck-1280x800`）**；其餘 3 組局內截圖（`02`、`03`、`04`）維持零變動（若因 M2-C 數值調校影響 `03-combat-tick-120` 血條像素，將於 M2-C PR 明確列出 Diff 並另請人類核准後才更新）。

---

## 3. 詳細功能與資料規格

### 3.1 M2-A：補齊 18 規則核心與 16 遺物

#### 新增 6 個規則核心（`src/data/rule-cores.json`）
| ID | 名稱 | 稀有度 | 分類 | 適用 | 確定性實作規格 |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `RC-11` | **高壓導電核** | `rare` | `element` | `any` | 攻擊帶 `shockRemaining > 0` 目標時，向距離 `≤ 2` 格內最多 2 隻鄰近敵人（可跨牆，依 `progress` 降序、再依 `id` 升序決定以保確定性）釋放本次傷害 `35%` 的電弧（標記 `isArcProc` 防遞歸） |
| `RC-12` | **腐蝕酸霧核** | `common` | `element` | `any` | 結算護甲時，目標每帶 1 層 `poisonStacks`，護甲額外 `-4`；允許破甲下限從 `-15` 延伸至 `-25`（若有 `RL-12` 則取更低值 `-30`） |
| `RC-13` | **淬火熱熔核** | `common` | `element` | `any` | 只要場上任意塔裝備 `RC-13`（或灼燒來源帶有熱熔標記 `burnHotMelt`），目標同時具 `chillRemaining > 0` 與 `burnRemaining > 0` 時，灼燒 DPS 加倍（`×2.0`） |
| `RC-14` | **雙重賦能核** | `legendary` | `element` | `any` | 攻擊命中套用 `elementSockets[0]` 時額外觸發第 2 次元素效果（單體狙擊紫塔第 2 次效率 `0.70`、其餘群攻塔 `0.60`） |
| `RC-16` | **死角孤島核** | `rare` | `geometry` | `any` | 計算塔相鄰 6 格中屬於 `state.path`（怪物路徑格）的數量 `k`（上限 5），攻速倍率 `×(1 + 0.14 * k)`（最高 `+70%`） |
| `RC-18` | **煉金賞金核** | `common` | `geometry` | `any` | 裝備此核的塔擊殺 `isElite` 目標時額外 `+12 G`；且每累積 25 擊殺（依 `tower.kills`）攻速永久 `+3%`（上限 `+30%`，即 250 殺滿層） |

#### 新增 8 個遺物（`src/data/relics.json`）
| ID | 名稱 | 分類 | 確定性實作規格 |
| :--- | :--- | :---: | :--- |
| `RL-07` | **晶體純化** | `economy` | 抽池升級（Lv.2–Lv.6）費用乘以 `0.8`（`Math.round`，與領主／Ascension 費用倍率相乘後取整） |
| `RL-08` | **雙生礦脈** | `economy` | 五選一合成跳階落地成塔（`matchCount >= 2`）時，寫入 `tower.mergeHasteBonus = 0.15`（永久 `+15%` 攻速） |
| `RL-10` | **連鎖反應器** | `element` | 全場任一帶 `shockRemaining > 0` 敵人死亡時，對距離 `≤ 1` 格周圍敵人施加 `2.0s` 感電（若無更高值則 `0.16`）並造成死者 `10% maxHp`（對 Boss 傷害上限為死者 `maxHp * 0.05` 或不超 2000，且以迭代佇列防深度遞歸爆棧） |
| `RL-11` | **劇毒濃縮瓶** | `element` | 劇毒疊層上限 `12 → 20`，單層基礎持續與延長上限 `5.0s → 4.0s` |
| `RL-12` | **碎甲重錘** | `element` | 全場有效破甲下限由 `-15` 解放至 `-30` |
| `RL-14` | **緊急護盾** | `risk` | 取得當下立即補滿 `tempShield = Math.max(tempShield, 2)`，且每次進入新地圖設為 `2`（不跨圖累加）；小怪/菁英漏怪優先扣除 `tempShield` 再扣 `hp`（Boss 進終點仍立即敗北） |
| `RL-15` | **菁英獵人** | `risk` | 全場對 `isElite || isBoss` 傷害 `×1.22`；每張圖第 5 波菁英戰利品額外賦予 `rewardDraft.rerollsLeft += 1`（支援 `REROLL_REWARD` 指令重骰規則核心選項） |
| `RL-16` | **雙核超載** | `risk` | 取得時 `maxHp = Math.max(4, maxHp - 4)` 並夾緊 `hp = Math.min(hp, maxHp)`；玩家可透過新指令 `DESIGNATE_OVERLOAD_TOWER` 指定全場最多 1 座 `tier >= 3` 的塔（`state.overloadTowerId`）額外解鎖第 2 個規則核槽（換圖重置可重新指定；不可切換至已裝 2 核以外的塔導致無故丟核，若切換目標且舊塔裝有 2 核須先卸除第 2 核才允許改指） |

#### 新增核心指令（`src/core/commands.ts`）
- `{ type: 'REROLL_REWARD' }`：消耗 `rewardDraft.rerollsLeft` 重骰當前尚未領取的規則核心／遺物選項（確保不重複、使用 `SeededRNG`）。
- `{ type: 'DESIGNATE_OVERLOAD_TOWER'; towerId: number }`：持有 `RL-16` 時指定某座 `tier >= 3` 塔獲得額外規則核心槽位。

---

### 3.2 M2-B：Map 3《稜鏡吞噬者》、6+ 地形變體與跨圖選圖詞條

#### 1. 三張主線地圖與地形變體池（`src/data/maps.json`）
- **Map 1（第 1 關）**：維持 `13×13` 單檢查點標準場地（保護 M1 既有黃金截圖 `02`、`03`、`04` 100% 像素一致！）。
- **Map 2 候選池（通關 Map 1 後 3 選 1，共 3 張 14×14 模板）**：
  1. `map_2_canyon`（雙子峽谷 — 標準平衡，中央岩柱＋雙檢查點，獎勵：標準）
  2. `map_2_narrow_gold`（金脈窄谷 — 窄通道雙檢查點，詞條：**怪物金幣與過波賞金 +30%**、怪物護甲 +10）
  3. `map_2_magma_rift`（熔岩裂隙 — 交錯岩帶，詞條：**怪物烈焰抗性 25%**、過圖戰利品規則核心必出稀有/傳說）
- **Map 3 候選池（通關 Map 2 後 3 選 1，共 3 張 15×15 模板，皆含 2 檢查點＋天然岩）**：
  1. `map_3_prism_sanctum`（稜鏡聖殿 — 標準終局 15×15 雙檢查點）
  2. `map_3_phantom_mine`（幽靈礦坑 — 開闊岩陣，詞條：**穿牆幽靈數量 +40%**、進圖立即額外回血 +4 HP）
  3. `map_3_obsidian_citadel`（黑曜堡壘 — 緊湊雙折返，詞條：**敵人血量 +12%**、開局額外 +1 次五選一且起始 +35 G）
- **跨圖詞條資料化（`MapModifier`）**：全部透過 `src/data/maps.json` + Zod 驗證定義，包含 `goldMult`、`armorBonus`、`hpMult`、`fireResist`、`phaserCountMult`、`bonusEntryHeal`、`bonusEntryGold`、`bonusWave1Draws`、`guaranteedHighRarityCore` 等純數值欄位。
- **新指令**：`{ type: 'PICK_NEXT_MAP'; mapId: string }`（在 Map 1/Map 2 關底 `REWARD` 結算階段，領完戰利品與休整後選擇下一張地圖與詞條並立即建圖開荒）。

#### 2. Map 3 10 波曲線與 Final Boss《稜鏡吞噬者（`BOSS_PRISMDEVOURER`）》
- 依 `docs/04-balance-and-tuning.md` §6.2 建立 Map 3 W1–W10 波次配置。
- **`BOSS_PRISMDEVOURER` 三階段確定性狀態機**（`enemy.bossPhase: 1 | 2 | 3`）：
  - **Phase 1（HP > 66%）— 高甲重裝**：額外護甲 `+35`（總計 95 護甲），穩定推進，考驗破甲與劇毒。
  - **Phase 2（33% < HP ≤ 66%）— 高速衝鋒**：切換為衝鋒態（移除額外護甲，移速 `+35%` 並具備直線加速特性），考驗迷宮彎道與冰霜減速。
  - **Phase 3（HP ≤ 33%）— 稜鏡分裂**：進入最終階段瞬間召喚 `2× SPLITTER`（沿當前進度點生成，繼承當前路徑），並將 Boss 冰霜韌性上限 `+40%`，考驗終局爆發與清雜。
- 擊敗 Map 3 Wave 10（`mapIndex === 2`）後進入 `VICTORY`！

---

### 3.3 M2-C：4 開局領主、12 格平滑天賦樹、Ascension 1–10 與 L3 千場平衡

#### 1. 局外設定檔與確定性注入（`src/data/meta.json`）
- **核心隔離原則**：`src/core/` 絕不直接讀取 `localStorage`；`createRunState(seed, runConfig?: RunConfig)` 接收純 JSON 資料 `RunConfig = { lordId, ascension, talentRanks }`（預設 `{ lordId: 'architect', ascension: 0, talentRanks: {} }`，確保所有 M0/M1 既有測試零破壞且完全向後相容！）。
- **4 位開局領主（`lords`）**：
  1. `architect`（迷宮建築師）：20 HP、25 G、每圖免費重骰 `+1`。
  2. `alchemist`（毒霧鍊金師）：開局持有 `RC-12` 腐蝕酸霧核、翡翠抽取權重 `+20%`、初始金幣 `-10 G`（15 G）。
  3. `geometer`（稜鏡幾何師）：開局持有 `RL-02` 六角折射鏡、藍寶石 60° 貫穿射程 `+1` 格、初始最大生命 `-3`（17 HP）。
  4. `gambler`（狂熱賭徒）：五選一同色同階補償權重提升（抽第 2–5 顆時有 18% 額外機率偏向已出現的同色同階）、重骰費用固定 `12 G`（不遞增）、抽池升級費用 `+15%`。
  *(註：依 Gate 2 決議，M2 Alpha 階段 4 位開局領主**全部預設解鎖**，方便直接試玩所有流派與進行 L3 平衡對照；正式解鎖門檻將於 M4 Beta 視需要調整。)*
- **12 格平滑天賦樹（`talents`，上限嚴控 ≤ 18%）**：
  | ID | 名稱 | 上限等級 | 每級效果 | 滿級效果 | 每級星塵花費 |
  | :--- | :--- | :---: | :--- | :--- | :---: |
  | `max_hp` | 強化基石 | 2 | 最大生命 +1 | +2 HP（20→22） | 25 / 50 |
  | `start_gold` | 初始礦藏 | 2 | 開局金幣 +5 G | +10 G（25→35） | 25 / 50 |
  | `free_transmute` | 免費置換 | 1 | 每圖免費置換顏色 +1 次 | +1 次/圖 | 40 |
  | `reward_reroll` | 戰利品重骰 | 2 | 過圖/菁英獎勵重骰 +1 次 | +2 次 | 35 / 65 |
  | `attack_speed` | 稜鏡共振 | 3 | 全場攻速 +3% | **+9%** | 30 / 60 / 95 |
  | `base_damage` | 晶體淬鍊 | 2 | 全場基礎傷害 +3% | **+6%** | 40 / 80 |
  - 總計 **12 級**，滿級純 DPS 乘區 = `1.09 × 1.06 = 1.1554`（`+15.54% ≤ 18%`），**支援一鍵免費洗點（退還 100% 星塵）**。
- **星塵結算公式**：敗北依到達總波次給 `totalWavesCleared * 4` 星塵；通關給 `60 + ascension * 15` 星塵（首次通關當前最高 Ascension 額外 `+40` 並解鎖 `maxUnlockedAscension + 1`，上限 10）。
- **Ascension 1–10（逐階累積）**：
  - `A1`：全怪物 HP `×1.12`
  - `A2`：菁英波（W5 / W8）額外 +1 隻 `HERALD` 護衛
  - `A3`：跨圖休整回血減半（`5 → 2 HP`）
  - `A4`：抽池升級費用 `×1.15`
  - `A5`：每張地圖於合法空位確定性生成 `+1` 格額外天然岩（必通過尋路連通驗證，絕不堵死起終點）
  - `A6`：全怪物基礎移速 `×1.08`，`CHARGER` 加速上限 `80% → 100%`
  - `A7`：開局共用最大生命 `-4`（20 → 16 HP）
  - `A8`：關底 Boss 韌性條基礎值 `×1.40`、基礎護甲 `+15`
  - `A9`：重骰基礎費用 `15 G → 20 G`（狂熱賭徒固定 `12 G → 15 G`）
  - `A10`：Map 3 Final Boss《稜鏡吞噬者》開局自帶 1 名 `HERALD` 光環領主護衛

#### 2. 局外持久化（`src/platform/storage.ts`）
- 新增 `meta_progression` 槽位（透過 `PlatformAdapter` 讀寫，含 Zod 驗證與損毀自癒）：
  `{ version: 1, stardust, totalStardustEarned, unlockedLords, maxUnlockedAscension, talentRanks, selectedLordId, selectedAscension }`。
- `active_run` 存檔升級為相容 `RunConfig` 與新狀態欄位（舊版 M1 存檔偵測後安全自動重設提示，絕不崩潰）。

#### 3. L3 千場蒙地卡羅平衡模擬與數值調校（`tests/sim/run-balance.ts`）
- 支援 `--runs=N --seed=S --ascension=A --strict`：
  - **PR CI 預設**（`npm run test:balance`）：跑 `N = 200` 場（約 12–20 秒內完成），強制斷言 0 Crash / 0 Softlock 與健康區間。
  - **千場驗收指令**（`npm run test:balance:1000`）：跑 `N = 1,000` 場（Ascension 0, 0 局外點, Architect）＋ 100 場 Monkey 對照組，輸出並驗證 `docs/04-balance-and-tuning.md` §8 全部 6 項指標：
    1. Heuristic Bot 通關率：`42% – 58%`
    2. 通關時平均剩餘 HP：`4.0 – 8.5 HP`
    3. Monkey Bot 通關率：`< 3%`
    4. 5 色寶石作為主力落地塔的勝率極差：`< 12%`
    5. 單一規則核心／遺物持有勝率上限：`< 78%`
    6. 堵路軟鎖 / Crash / Invariant Violation：`0%`
- 同時補跑 **Ascension 10 壓力煙霧驗證**（確認 A10 顯著比 A0 難且 0 軟鎖／0 異常）。

---

## 4. 全域不變量擴充（`src/core/invariants.ts`）

隨 M2 系統擴充，每 Tick 與存檔載入新增強制檢查：
1. `state.mapIndex ∈ [0, 2]` 且 `state.tempShield >= 0`（有限整數）。
2. `state.overloadTowerId` 若非 `null`，必為持有 `RL-16` 且指向場上既有 `tier >= 3` 塔。
3. 裝備 `RL-16` 指定的塔允許最多 `2` 顆規則核心（若同時 `overcharge >= 1`，規則核槽上限為 `2`，不無限疊加至 3）。
4. `state.runConfig.ascension ∈ [0, 10]`，且所有天賦等級落在 `meta.json` 定義的 `[0, maxRank]` 區間。
5. `BOSS_PRISMDEVOURER` 的 `bossPhase ∈ [1, 3]`，且所有敵人 `poisonStacks.length <= maxPoisonStacks(state)`。

---

## 5. 驗收標準（M2 全部子階段 Gate 3 & Gate 4）

1. **L1 (`npm run verify:l1`)**：`tsc --noEmit` + `eslint .`（`src/core/` 零瀏覽器依賴）+ `vite build` + `tests/verify-dist.mjs` 全綠。
2. **L2 (`npm run test:unit`)**：
   - 全 18 個規則核心與 16 個遺物皆有獨立可重複驗證的單元測試；
   - Map 3 與 `BOSS_PRISMDEVOURER` 三階段、跨圖選圖詞條、4 領主、12 格天賦樹（≤18% 驗證與免費洗點）、Ascension 1–10 皆有單元測試；
   - 存檔往返 Bit-exact 與 Replay Determinism 在新指令／3 圖跨圖流程下 100% 一致。
3. **L3 (`npm run test:balance` & `npm run test:balance:1000`)**：
   - 1,000 場模擬全數落入 §3.3 所列 6 項平衡健康區間，數據實錄更新至 `docs/04-balance-and-tuning.md` 或交接檔。
4. **L4 (`npm run test:bot`)**：
   - Fuzz Monkey（涵蓋所有新指令 `REROLL_REWARD` / `DESIGNATE_OVERLOAD_TOWER` / `PICK_NEXT_MAP`）0 Crash / 0 Invariant Violation；
   - Heuristic Bot 完整跑通 3 圖 30 波、0 Softlock。
5. **L5 (`npm run test:visual`)**：
   - 雙解析度（`1280×720` & `1280×800`）全部通過、0 Console Errors；
   - M2-A & M2-B 維持 **0 張 Golden PNG 變動**；M2-C 僅更新經核准的標題頁基線並補上領主／天賦樹／Ascension E2E 持久化測試。
6. **每個子階段（M2-A / M2-B / M2-C）皆獨立走完**：實作 PR → GitHub Actions CI 全綠 → 隔離上下文獨立 QA（Gate 4 `APPROVE`）→ 人類確認合併。

---

## 6. Gate 2 核准紀錄

- **狀態**：`[x] 核准進入實作` / `[ ] 需修改`
- **核准人**：創意總監 / 製作人（2026-12-09，PR #12 合併）
- **核准決議**：
  1. 同意拆為 **M2-A（18 核心＋16 遺物）→ M2-B（Map 3＋跨圖選圖詞條）→ M2-C（4 領主＋12 格天賦樹＋A1–A10＋L3 千場平衡）** 三個獨立 PR 循序推進。
  2. 同意於 **M2-C** 新增標題頁入口時更新雙解析度 `01-title-screen.png` 黃金截圖基線（M2-A / M2-B 維持零變動）。
  3. **Alpha 階段 4 位開局領主全部預設解鎖**。
