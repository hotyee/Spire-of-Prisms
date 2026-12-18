# 03. 技術規格與架構藍圖（Tech Spec）

> **目標**：定義讓「確定性模擬 + 自動試玩 Bot + 千場平衡模擬 + 無頭截圖比對 + Web Demo / Steam 雙端發行」得以長期穩定運作的軟體邊界。

---

## 1. 技術選型與版本鎖定

| 項目 | 鎖定選型 | 備註 |
| :--- | :--- | :--- |
| **語言與編譯** | TypeScript 5.7+（`strict: true`、`noUncheckedIndexedAccess: true`） | 100% 靜態型別 |
| **建置與打包** | Vite 6 + Node.js >= 22 | Web 端輸出 `dist/` 至 Cloudflare Pages |
| **渲染層** | M0–M2：Canvas2D Greybox（抽象於 `src/render/`）<br>M3+：**PixiJS v8（WebGL2/WebGPU）** | 渲染器實作 `GameRenderer` 介面，可無痛替換 |
| **UI / HUD 層** | 原生 DOM + CSS（模組化元件，集中於 `src/ui/`） | 高密度策略介面與多語系排版最優解 |
| **資料驗證** | **Zod**（`src/data/schema.ts`） | 啟動時驗證所有 `src/data/*.json` |
| **測試與品質** | ESLint 9（邊界守門）+ **Vitest**（L2）+ `tsx` CLI（L3/L4）+ **Playwright**（L5，M1 啟用） | 覆蓋 L1–L5 自動化金字塔 |
| **Steam 發行封裝** | **Electron + `steamworks.js`**（M4/M5 啟用） | 透過 `PlatformAdapter` 抽離存檔、雲端同步與成就 |
| **目標執行環境** | 桌機 1280×720（16:9）至 4K；Steam Deck 1280×800（16:10）；鎖定 60Hz 邏輯步長 | 視覺與 UI 皆須支援 16:9 與 16:10 |

---

## 2. 分層架構與嚴格單向依賴

```text
[DOM / Keyboard / Bot / Replay Driver]
                 │
           (GameCommand)
                 ▼
   ┌───────────────────────────┐       (Read-Only Validated Config)
   │  src/core/ Headless Core  │ ◀─────────────────────────────── [src/data/*.json + schema.ts]
   └─────────────┬─────────────┘
                 │  (Read-Only GameState + DomainEvent[])
                 ▼
   [src/render/ + src/ui/ + src/audio/]
                 │
          (PlatformAdapter)
                 ▼
   [Web localStorage / Electron Steamworks]
```

### 目標目錄結構（Track B）

```text
src/
├── core/                    # 100% 純 TypeScript，零 DOM/瀏覽器/渲染依賴
│   ├── rng.ts               # SeededRNG（Mulberry32，狀態可序列化）
│   ├── hex.ts               # 六角座標、距離、60° 遇牆停止射線、多檢查點 A* 尋路
│   ├── types.ts             # GameState、實體、DomainEvent 等純資料型別
│   ├── commands.ts          # GameCommand 聯合型別與統一 dispatchCommand() 入口
│   ├── hash.ts              # canonicalSerialize() 與 hashState()（FNV-1a 64/32-bit）
│   ├── invariants.ts        # assertInvariants(state) 每 Tick 狀態不變量檢查
│   ├── state.ts             # createInitialState()、serializeState()、deserializeState()
│   ├── build.ts             # 五選一、點石成寶、拆牆、合成/超載、鑲嵌、規則核心裝備
│   ├── combat.ts            # 瞄準、五色六角攻擊形狀、元素狀態、五晶稜鏡化、傷害結算
│   ├── waves.ts             # 波次生成、怪物移動、穿牆幽靈、過波與跨圖切換
│   └── simulation.ts        # stepSimulation(state, fixedDt, commands?) 總調度與公開 API
├── data/                    # 純文字 JSON 平衡設定檔 + Zod Schema 驗證
│   ├── schema.ts            # Zod Schema 與 getGameConfig() 單例載入器
│   ├── gems.json            # T1–T7 寶石數值、5 色形狀/效率 E、元素數值、合成/超載規則
│   ├── rule-cores.json      # 規則核心定義表（現有 12 個 → M2 擴至 18 個）
│   ├── relics.json          # 遺物定義表（現有 8 個 → M2 擴至 16 個）
│   ├── enemies.json         # 怪物原型與 Boss 參數
│   ├── maps.json            # 地圖地形模板、檢查點與波次配置
│   └── economy.json         # 抽池機率表、重骰/拆牆/置換/升池費用、共用 HP 規則
├── platform/                # 平台抽象層（Web Demo vs Electron Steam）
│   ├── types.ts             # PlatformAdapter 介面（save/load/unlockAchievement/isDemo）
│   └── web.ts               # 瀏覽器實作（localStorage；M4 新增 electron-steam.ts）
├── render/                  # 渲染層（實作 GameRenderer 介面，M3 切 PixiJS v8）
│   ├── renderer.ts          # GameRenderer 介面定義
│   └── canvas2d.ts          # M0–M2 灰盒 Canvas2D 實作（從 src/render.ts 遷移）
├── ui/                      # HUD、面板與輸入轉譯（DOM -> GameCommand）
├── audio/                   # Web Audio 合成音效（消費 DomainEvent）
└── main.ts                  # 固定步長迴圈 + ?testMode=1 測試驅動掛鉤
tests/
├── unit/                    # L2: Vitest 單元、不變量、存檔往返、重播確定性、Schema 驗證
├── sim/                     # L3: 蒙地卡羅平衡模擬 CLI（run-balance.ts）
├── bots/                    # L4: Fuzz Monkey Bot + Heuristic Playtest Bot（run-bots.ts）
└── visual/                  # L5: Playwright 無頭截圖比對（M1 啟用）
```

---

## 3. Command、Replay 與確定性設計

### 3.1 統一指令入口（Command Pattern）
所有玩家輸入與 AI Bot 操作皆必須轉成純資料 `GameCommand`，經由 `dispatchCommand(state, cmd)` 執行（同時支援記錄於 `ReplayLog`）：
- `PLACE_CANDIDATE` / `REMOVE_CANDIDATE` / `SELECT_CANDIDATE`
- `CONFIRM_BUILD_TOWER` / `CONFIRM_SOCKET_TOWER`
- `DEMOLISH_WALL` / `REROLL_CANDIDATES` / `TRANSMUTE_CANDIDATE` / `UPGRADE_POOL`
- `EQUIP_RULE_CORE` / `UNEQUIP_RULE_CORE`
- `SET_TOWER_TARGETING` / `PIN_TOWER_DIR` / `PIN_TOWER_HEX`
- `START_WAVE` / `CLAIM_LOOT` / `CHOOSE_TRANSITION` / `NEXT_MAP`

### 3.2 固定步長與重播格式
- **固定邏輯步長**：`FIXED_DT = 1 / 60` 秒；`GameState` 內記錄遞增整數 `tick: number`。
- **Replay 格式**：
  ```ts
  export interface ReplayLog {
    version: number;
    seed: number;
    configHash: string;
    commands: Array<{ tick: number; cmd: GameCommand }>;
  }
  ```
- **State Hash（`hashState(state)`）**：
  - 排除純視覺暫態陣列（`visuals`、`sounds` 等僅供表現層消費的欄位，或另外分出 `DomainEvent[]`），對核心邏輯狀態做鍵名排序後的穩定序列化與 FNV-1a 雜湊。
  - **保證**：同 `(seed, commands)` 重跑兩次，或中途 `deserializeState(serializeState(state))` 後繼續模擬 100 ticks，最終 `hashState` **100% 一致**。

---

## 4. 全域狀態不變量清單（`src/core/invariants.ts`）

於測試與 Bot 每 Tick / 每 Command 後強制檢查：
1. **有限數檢查**：`state.gold`、`state.hp`、`state.maxHp`、`state.simTime`、所有敵人 `hp / maxHp / x / y`、所有塔 `cooldown / totalDamage` 皆為有限數（無 `NaN` / `Infinity`）。
2. **數值區間合法**：`0 <= state.hp <= state.maxHp`、`state.gold >= 0`、`state.poolLevel` 落在合法範圍。
3. **塔與網格一致性**：
   - 每座 `tower` 所在 `coord` 在 `tiles` 必為 `'tower'`，且不重複座標。
   - 每座塔 `tier ∈ [1, 7]`、`overcharge >= 0`、`sockets.length <= maxSockets(tier)`、`ruleCoreIds.length <= getMaxRuleCoreSockets(tower)`、同塔不重複裝備相同規則核心、不同塔不可同時裝備同一顆規則核心。
4. **路徑連通性**：除 `GAME_OVER / VICTORY` 外，`state.path` 必為非空有效路徑，起點至所有檢查點至終點連通（防堵路不變量）。
5. **無幽靈狀態**：`state.enemies` 中不存在 `hp <= 0` 的存活敵人；`candidates` 僅在 `PLACE_5` 階段存在且數量 `<= 5`。

---

## 5. L1–L5 自動化驗證與 CI 整合策略

| 層級 | M0 落地範圍 | M1+ 擴充 |
| :--- | :--- | :--- |
| **L1 靜態與邊界** | `tsc --noEmit` + ESLint 9（`src/core/**` 禁 DOM/`Math.random`/`Date.now`/外部渲染匯入）+ `vite build` | 維持每個 PR 必跑 |
| **L2 單元與不變量** | Vitest 遷移既有 9 測試 + 新增 Zod Schema 驗證 + 每 Tick `assertInvariants` + 存檔往返 Bit-exact + Replay Determinism | 隨新系統持續補齊 |
| **L3 平衡模擬** | `tests/sim/run-balance.ts` 跑指定場數（PR 預設 50–100 場快速煙霧、支援 `--runs=1000`）輸出勝率/平均剩餘 HP/死因分布 JSON 報告 | M2 補齊 3 圖 30 波後正式鎖死 `04-balance-and-tuning.md` 勝率區間斷言 |
| **L4 AI 自動試玩 Bot** | `tests/bots/run-bots.ts` 內建 **Fuzz Monkey Bot**（隨機合法/非法指令，0 Crash / 0 不變量違規）與 **Heuristic Bot**（自動建迷宮/合成/鑲嵌/裝核/打完波次，含防軟鎖偵測） | 隨新地圖與 Boss 行為擴充啟發式規則 |
| **L5 無頭截圖比對** | 預留 `window.__GAME_DRIVER__` 介面規格（`?testMode=1`） | M1 正式啟用 Playwright + Golden Baselines（1280×720 & 1280×800） |

---

## 6. M3（PixiJS v8）與 M4/M5（Electron Steam）預留接縫

- **渲染接縫（`GameRenderer`）**：`main.ts` 僅透過 `renderer.render(state, uiViewState)` 驅動畫面，M0–M2 實作為 `Canvas2DRenderer`，M3 新增 `PixiRenderer`（WebGL2 + Bloom + Custom Shader + Particles）時 **零改動 `src/core/` 與 `src/ui/`**。
- **平台接縫（`PlatformAdapter`）**：所有存檔讀寫、成就觸發、Demo/Full 版本判斷走 `PlatformAdapter`；Web Demo 實作 `WebPlatformAdapter`（`localStorage`），Steam 版注入 `ElectronSteamAdapter`（IPC → `steamworks.js` + Steam Cloud）。
