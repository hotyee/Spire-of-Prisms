# Insert Spec: 怪物七色軟剋制深化 × 新怪（CHANTER / PRISM_SHELL）× 新詞綴

- **狀態**：人類核准（2026-12-25）
- **對應項目**：#3（接在 #2 方案 A PR #150 之後；先 #3 再 #1 Ascension 1–10 重做）
- **QA 風險分級**：
  - **PR-A（Core + Data + L2 + L3 坡度校準）**：**完整 QA**
  - **PR-B（Render + 詠唱／硬化視覺表現）**：**輕量 QA**

## 目標
讓《稜鏡尖塔》的 7 色異常狀態與路線圖事前預覽更緊密連動：有對應寶石色時處理明顯更快／可打斷關鍵技能，沒有對應色時仍可憑 DPS、迷宮與空間石板通關（「軟剋制、零門票」）。

## 範圍內（In Scope）
### 1. 既有怪物深化（零額外減傷）
- **護盾系（`AEGIS`、`shielded` 詞綴、護盾 Boss）**：
  - 🔴 紅晶燃燒 DoT 在 Spire 2.0 對護盾造成 `2×` 融盾傷害。
  - 🟠 橙晶易傷（`vulnRemaining > 0`）期間，所有攻擊直接無視護盾打在本體 HP。
- **加速系（`CHARGER`、`BERSERKER`）**：
  - 🔵 藍晶緩速期間立即重置累積速度加成（`straightSteps = 0` / `aliveTime = 0`）且暫停累積。
- **`JUGGER`（石基重裝體）**：
  - 受擊硬化：每承受 5 次非真傷直接命中，護甲 `+8`（上限 `+40`）；🟣 紫晶破甲立即清空硬化層數與計數，且破甲期間不再疊加。

### 2. 新增 2 隻特色怪（已移除 `ADAPTIVE_CORE`）
- **`CHANTER` 星詠祭司**（怕 🟡 黃晶停頓；Act 1 F3+ 起）：每 4s 原地詠唱 `1.5s`，完成時為 2 格內友軍上 `20%` 護盾＋`rallyTimer 3.0s`。詠唱期間受黃晶停頓或空間石板位移（`slate_repulse` / `slate_vortex`）→ 立即打斷、額外硬直 `1.0s`、重置 `4.0s` 冷卻。
- **`PRISM_SHELL` 稜鏡殼偶**（怕 🟢 綠毒 ＋ 🟠 橙易傷；Act 2+ 起）：護甲 `65` 且具「單發直傷軟上限」（超過 `12% maxHp` 的部分衰減 `70%`）；易傷期間上限放寬至 `25% maxHp`；綠晶真傷劇毒 DoT 不受單發上限影響。

### 3. 新增 2 個行為詞綴 & 3 個軍團
- **`hardened_carapace`（受擊硬化）**：怪物每受 4 次非真傷直傷護甲 `+6`（上限 `+36`），被紫晶破甲清空且不再疊加（與 `JUGGER` 併存時每 4 次 `+8`，上限 `+48`）。
- **`kinetic_rush`（動能湧流）**：怪物未受緩速時每秒移速 `+3%`（上限 `+45%`），受藍晶緩速立即歸零。
- 新軍團（均避開 Act 1 F0）：`chanter_aegis`（Act 1 F3+）、`prism_carapace`（Act 2+）、`astral_choir`（Act 2+ 菁英池）。

### 4. L3 難度坡度回調
- 維持方案 A 連續 `7 層/章` 步長，微調 [`buildSpireWaveDef`](../../src/core/spire.ts) 每層成長底數（`1.215` → 實測校準，目標 A0 熟練 Bot 勝率 `55%–65%`）。

## 範圍外（Out of Scope）
- 不做 `ADAPTIVE_CORE` 或 `prismatic_ward`。
- 不改 `tests/sim/run-balance.ts` 或放寬任何 `--strict` 門檻。
- PR-A 不改黃金截圖基線；`CHANTER` / `PRISM_SHELL` 專有視覺／詠唱蓄力環留待 PR-B。

## 切分計畫（PR ≤ 600 行）
- **PR-A**：`types` / `schema` / `data` / `combat` / `waves` / `spire` / `invariants` / 最小安全渲染相容 / L2 單元測試 / L3 坡度校準。
- **PR-B**：PixiJS v8 + Canvas2D 補齊 `CHANTER` 詠唱光環與 `PRISM_SHELL` 稜鏡菱殼表現（與敵人圖集掛鉤）。

## 驗收條件
1. `verify:l1`（typecheck + eslint 邊界 + build）、L2 全單元測試、L3 `test:balance`、L4 `test:bot` 全綠。
2. 單元測試完整覆蓋紅 `2×` 燒盾、橙穿盾、藍重置加速、`JUGGER`／`hardened_carapace` 硬化與紫清空、`CHANTER` 詠唱完成／黃打斷／位移打斷、`PRISM_SHELL` 軟上限與綠毒穿透。
3. `CHANTER` / `PRISM_SHELL` 不出現在 Act 1 F0，既有關卡／黃金截圖測試不受破壞。
