# Gate 2 Spec — 全頁面極簡圖示化改版（`ui-minimal-zero-text`）

> **狀態**：草案待人類確認（Gate 2）
> **關聯基準**：[`docs/design/spire-2-pillars.md`](../design/spire-2-pillars.md)、[`AGENTS.md`](../../AGENTS.md)（§3.6 PR 軟上限、§5 防作弊鐵律）
> **核心決議**：圖示＋數字為主、零說明句、必要處最多保留 **2 字微標籤**，詳細規則與數值公式全數移至 Hover `title` 提示（與無障礙 `aria-label`）；移除常駐文字教學橫幅（[`ftue-guide.ts`](../../src/ui/ftue-guide.ts)），改以目標格／按鈕發光脈衝與箭頭指引。
> **QA 風險分級**：PR-1～PR-3 為 **輕量 QA**（純 UI／渲染／樣式，不觸及 `src/core/` 與 `src/data/`）；PR-4 若調整 `tests/visual/*.spec.ts` 既有斷言與經核准的 Golden Baselines，依 §3.7 註記確認。

---

## 1. 設計目標與硬紅線

### 1.1 視覺與資訊密度原則
1. **零說明句（Zero Prose）**：所有頁面、卡片、橫幅、彈窗與空狀態皆**不顯示完整句子**（禁止 `。`、`；` 或 ≥8 字解釋段落）。
2. **圖示＋數字優先（Icon + Number First）**：資源、屬性、效果、費用、冷卻、倍率與階級一律以「單色幾何 SVG 圖示＋精簡數字／公式（如 `+25%`、`2s`、`3×`、`12G`、`4↻`、`T2`、`Lv.2`）」表達。
3. **2 字微標籤上限**：僅在純圖示仍可能混淆的實體／按鈕／分頁保留 **≤ 2 字微標籤**（如 `配方`、`設定`、`選單`、`重開`、`鎖定`、`解鎖`、`重骰`、`拔晶`、`操作`、`塔訊`、`遺物`、`波次`、`開始`、`爆破`、`貫穿`、`連鎖`、`毒池`、`狙擊`）。
4. **可探索細節保留（Progressive Disclosure）**：原本的規則文案、Lore 副標、數值公式與鍵盤提示統一收斂到 Hover `title` 屬性與 `aria-label`，維持可理解度與無障礙存取，但不佔據版面視覺噪音。
5. **不碰核心層（Pure Presentation）**：嚴禁修改 `src/core/`、`src/data/`、`GameState` 或存檔格式；同步修正 `index.html` 圖例列殘留的舊版異常提示（紅／藍／黃為純原色方案 A：爆破／貫穿／連鎖，零燃燒／寒霜／感電）。
6. **手機版優先相容**：直向 `390×844` 與橫向 `844×390` 均須零水平溢位、零重疊，所有可點擊圖示按鈕觸控區域 ≥ `36px`（主操作 ≥ `42px`）。

### 1.2 美術一致性
- 沿用 [`src/ui/icons.ts`](../../src/ui/icons.ts) 的 `ASTROLABE_ICONS` 風格：`viewBox="0 0 16 16"`、單色 `stroke="currentColor"`、`stroke-width="1.4"`、圓角端點（古銅金／霧白《斷光紀》調性），必要處搭配元素語意色點（紅 `#f43f5e`、藍 `#38bdf8`、黃 `#facc15`、綠 `#22c55e`、紫 `#a855f7`）與 PR #104 的 4 流派立繪頭像。
- 禁止彩色系統 Emoji（如 `💎`、`🔊`、`⏸`、`▶`、`🧊`、`🗺️`、`📳`、`⬜`）混雜於正式 HUD／彈窗，統一替換為幾何 SVG 圖示。

---

## 2. 統一圖示與微符號對照表

### 2.1 基礎資源與導覽（擴充 [`src/ui/icons.ts`](../../src/ui/icons.ts)）

| 類別 | Icon ID | 視覺造型 | 顯示範例 | Hover `title` |
| :--- | :--- | :--- | :--- | :--- |
| 層數 | `layer` | 疊層菱形（既有） | `1/27` | 當前層數 / 總層數 |
| 生命 | `heart` | 心形輪廓（既有） | `20/20` | 生命值 |
| 金幣 | `coin` | 圓幣 `$`（既有） | `25` | 金幣 |
| 路徑 | `path` | 雙節點折線（既有） | `18 · 13.3s` | 路徑格數 · 通過時間 |
| 抽池 | `pool` | 六角核心（既有） | `Lv.1` / `↑2 · 30G` | 抽池等級與升級費用 |
| 配方 | `recipe` | 四芒星（既有） | `[icon]` | 16 組煉晶覺醒配方 |
| 速度 | `speed` | 雙箭頭（新增） | `1x` / `2x` / `4x` | 戰鬥倍速 |
| 暫停/繼續 | `pause` / `play` | 雙槓 / 三角（新增） | `[icon]` | 暫停 / 繼續 |
| 音效/靜音 | `soundOn` / `soundOff` | 喇叭波紋 / 叉（新增） | `[icon]` | 音效開關 |
| 撤銷 | `undo` | 弧形返回箭（新增） | `[icon]` | 撤銷上顆放置 |
| 鎖定/解鎖 | `lock` / `unlock` | 鎖頭閉/開（新增） | `[icon]` / `鎖定` | 鎖定 / 解鎖候選珠 |
| 重骰 | `dice` | 骰面（新增） | `[icon] 0G` / `12G` | 重骰候選珠 |
| 拔晶 | `extract` | 菱晶向上抽出（新增） | `[icon]` | 拔出輔助寶石至背包 |
| 旋轉 | `rotate` | 圓弧箭頭（新增） | `[icon] 60°` | 免費旋轉古代稜鏡 |
| 升星/合成 | `merge` | 雙三角合流（新增） | `[icon] T2` | 合成升階 |
| 高地 | `elevation` | 階梯平台（新增） | `[icon] +1` | 高地射程加成 |
| 視角 2.5D/2D | `cube` / `mapFlat` | 立體方塊 / 平面格（新增） | `2.5D` / `2D` | 切換渲染視角 |
| 震動 | `shake` | 震波方框（新增） | `[icon]` | 畫面震動開關 |
| 確認/關閉 | `check` / `close` | 勾 / 叉（新增） | `[icon]` | 確認 / 關閉 |

### 2.2 戰鬥屬性與 3 核心異常（對齊方案 A）

| 屬性/異常 | Icon ID | 視覺造型 | 顯示範例 | Hover `title` |
| :--- | :--- | :--- | :--- | :--- |
| 傷害 | `dmg` | 劍鋒 / 尖菱 | `61` | 單發傷害 |
| 攻速 | `rate` | 閃電 / 節拍弧 | `1.4/s` | 每秒攻擊次數 |
| 射程 | `range` | 同心圓準星 | `4` | 攻擊射程（格） |
| 爆破（紅） | `aoe` | 擴散環 | `● 爆破` / `R1` | 紅：高傷慢速環爆（純原色零異常） |
| 貫穿（藍） | `ray` | 60° 直射線 | `● 貫穿` / `60°` | 藍：中傷長射貫穿（純原色零異常） |
| 連鎖（黃） | `chain` | 折線電弧 | `● 連鎖` / `3×` | 黃：低傷高頻連鎖（純原色零異常） |
| 毒池（綠） | `poison` | 滴落毒液（`#22c55e`） | `[icon] ×5` | 劇毒疊層（真傷持續） |
| 緩速（霜） | `chill` | 六角冰晶（`#38bdf8`） | `[icon] -35%` | 緩速減移速 |
| 易傷（破） | `vuln` | 裂盾三角（`#f97316`） | `[icon] +25%` | 易傷增傷 |
| 折射 | `prism` | 稜鏡分光三角 | `[icon] +25%` | 折射增傷倍率 / 上限 |

### 2.3 FTUE 教學取代策略（移除文字橫幅）
- 移除 [`src/ui/ftue-guide.ts`](../../src/ui/ftue-guide.ts) 的 `renderFtueGuide` 與常駐 `#ftue-guide` 文字條，並保留或遷移 `COLORBLIND_SYMBOLS`、`formatGemSymbol` 至 `src/ui/icons.ts`（供 `screens.ts` 複用）。
- 以純視覺引導取代文字句子（僅 CSS class 與 `aria-label`）：
  1. `pick_node`：星盤可選節點呼吸金環脈衝（`is-guide-pulse`）＋小型向下指引箭頭。
  2. `place_5`：候選格 / 操作面板「放滿 5 顆」進度點（`●●○○○`）呼吸高亮。
  3. `start_wave`：「開始」主按鈕呼吸金環脈衝。
  4. `use_terraform`：首張地貌卡外框微脈衝，不彈文字框。
- 刪除 `src/style.css` 中不再使用的 `.ftue-*` 樣式，並保留設定頁中的色盲符號切換選項。

---

## 3. 各頁面改版範圍表

| 模組 | 檔案（現行行數） | 移除項目 | 改版後呈現 |
| :--- | :--- | :--- | :--- |
| **圖示與工具** | [`src/ui/icons.ts`](../../src/ui/icons.ts) (29) | 零散內聯 SVG 與彩色 Emoji | 集中管理 `ASTROLABE_ICONS`（擴充約 25 個幾何圖示）＋ `renderStatChip()` / `formatGemSymbol()` |
| **主畫面 / 選角 / 結算 / 殿堂 / 設定 / 配方** | [`src/ui/screens.ts`](../../src/ui/screens.ts) (821) | 學派長句 `shortRule` / `tradeoff` / `description`、設定頁敘述段落、結算長標語、Emoji 開關狀態 | 學派卡：`立繪 + 流派名 + 核心數值微徽章（如 ↻×4 / +25%）`；設定項：`圖示 + 2 字名 + 開關徽章`；結算：`大圖示 + A0/勝敗 + 層/殺/金數字格`；配方表：`色點 + 色點 → 覺醒符號 + 效果圖示` |
| **星圖 / 營地 / 奇遇 / 擴張 / 雕塑三選一** | [`src/ui/spire-map.ts`](../../src/ui/spire-map.ts) (410) | 節點／事件／營地／擴張敘述句 | 節點卡：節點類型 SVG＋難度星／獎勵圖示＋金幣；營地：大圖示按鈕（`+HP`、`↑池`、`+卡` 等）；奇遇：選項按鈕僅顯示「代價徽章 → 收益徽章」；雕塑三選一：`地貌縮圖 + 名稱/數字 + Hover 詳情` |
| **頂欄 HUD / 圖例 / 分頁** | [`index.html`](../../index.html) (121) | `斷光紀` 冗餘副標文字、舊版圖例 `title`、按鈕文字噪音 | 頂欄保留學派圓頭像、`1/27`、`20/20`、`25`、`18 · 13.3s`、`Lv.1 [↑2 30G]`；右側純圖示按鈕（`配方` / `1x` / `⏸` / `🔊` / `⚙` / `☰` / `↻`）；修正圖例 `title` 對齊方案 A |
| **模式橫幅 / 操作面板 / 手牌** | [`src/ui/action-panel.ts`](../../src/ui/action-panel.ts) (395) | `#mode-banner` 長句、`terraform` 卡長描述、按鈕副標 | `#mode-banner`：圖示＋精簡目標數（如 `[放珠] 3/5`、`[地貌] 選格`）；地貌／石板卡：幾何圖示＋費用/數值徽章（`+25%`、`40%`、`4↻`）＋Hover `title` |
| **行動觸控確認列** | [`src/ui/touch-preview.ts`](../../src/ui/touch-preview.ts) (325) | 多餘動詞說明句 | `#touch-action-bar`：`[預覽] #1`、`[✔] 確認` / `[↻] 鎖定` / `[✕]` 精簡觸控鈕（`≥42px`） |
| **塔訊檢視器 / 背包 / 波次** | [`src/ui/inspector-panel.ts`](../../src/ui/inspector-panel.ts) (345) | 空狀態教學句、插槽說明段 | 空狀態僅保留淡色準星圖示；塔訊採 3 格緊湊數值條（`傷害/攻速/射程`）＋高地徽章（`▲ +1`）＋異常圖示徽章＋純圖示插槽與拔晶鈕；背包改為 `[💎] 數字` 計數＋寶石圓徽網格 |
| **商店 / 遺物 / 獎勵彈窗** | [`src/ui/run-modals.ts`](../../src/ui/run-modals.ts) (350) | 商店／遺物／事件長段說明 | 卡片採「圖示＋精簡效果式（如 `+25%` / `×2` / `0G`）＋價格徽章」，完整描述收入 Hover `title` |
| **FTUE 橫幅移除** | [`src/ui/ftue-guide.ts`](../../src/ui/ftue-guide.ts) (118) + `src/main.ts` | 常駐 `#ftue-guide` 文字條與 `.ftue-*` 樣式 | 以 `resolveFtuePulseTarget`（或既有狀態判斷）驅動星盤節點／「開始」鈕／地貌卡 CSS 呼吸脈衝 |

---

## 4. 分階段 PR 切分（每 PR 正式程式碼 ≤ 600 行）

| PR | 分支建議 | 範圍 | 影響測試與風險分級 |
| :--- | :--- | :--- | :--- |
| **PR-1** | `feat/ui-zero-text-screens` | 擴充 [`src/ui/icons.ts`](../../src/ui/icons.ts) ＋ 改造 [`src/ui/screens.ts`](../../src/ui/screens.ts)、[`src/ui/spire-map.ts`](../../src/ui/spire-map.ts) 與對應 CSS | 輕量 QA；先跑 L1 + L2，預期會觸發 `01-title-screen.png` 差異 |
| **PR-2** | `feat/ui-zero-text-hud` | 改造 [`index.html`](../../index.html)、[`src/ui/action-panel.ts`](../../src/ui/action-panel.ts)、[`src/ui/touch-preview.ts`](../../src/ui/touch-preview.ts)、[`src/ui/expansion-banner.ts`](../../src/ui/expansion-banner.ts) 與對應 CSS；修正方案 A 圖例 | 輕量 QA；同步檢視手機 `390×844` / `844×390` |
| **PR-3** | `feat/ui-zero-text-inspector` | 改造 [`src/ui/inspector-panel.ts`](../../src/ui/inspector-panel.ts)、[`src/ui/run-modals.ts`](../../src/ui/run-modals.ts)；移除 [`src/ui/ftue-guide.ts`](../../src/ui/ftue-guide.ts) 文字橫幅改為脈衝指引 | 輕量 QA；保留 `formatGemSymbol` 供色盲模式使用 |
| **PR-4** | `test/ui-zero-text-baselines` | 對齊 [`tests/visual/`](../../tests/visual/) 文字斷言為語意 `data-*` / `aria-label` / 精簡徽章，**展示 9 張截圖 Diff 並經人類明確核准後**統一執行 `--update-snapshots` | 觸及 `tests/` 既有斷言；**嚴禁未核准先覆寫基線** |

> **受影響的既有 L5 斷言清單（PR-4 統一對齊）**：
> - `tests/visual/vertical-slice.spec.ts`：`傷害`、`🔇`、`▶ 繼續` / `⏸ 暫停`、`A5`/`A0`、`📳 開啟中` / `⬜ 已關閉`、`鎖定此珠` / `解鎖此珠` / `重骰 (免費)`、`🧊 2.5D 立體` / `🗺️ 2D 平面`、`高地優勢` / `+1射程`、`稜鏡尖塔登頂勝利` / `防線失守`、`效率`、`💎 輔助寶石背包`、`煉晶覺醒合成表（全部 16 組）`
> - `tests/visual/spire-nodes-and-schools.spec.ts`：`💎 輔助寶石背包`、`古代稜鏡`
> - `tests/visual/mobile-responsive.spec.ts`：`預覽 #1`、`預覽確認` / `單點直放`、`鎖定方向`
> - `tests/visual/spire-expansion.spec.ts`：`星盤擴張`

---

## 5. 驗收標準（Acceptance Criteria）

1. **零說明句**：逐頁檢視主畫面、選角、星圖、營地、奇遇、雕塑三選一、戰鬥 HUD、模式橫幅、操作面板、塔訊檢視器、背包、商店、獎勵、設定、配方表、結算與通關殿堂，均無長句或解釋段落。
2. **圖示語意清晰＋Hover 完整**：所有核心操作與狀態（資源、屬性、毒／緩／易傷、鎖定、重骰、拔晶、旋轉、高地）均具備一致幾何 SVG＋數字，且 Hover `title` / `aria-label` 保留完整說明。
3. **無核心層變動**：`git diff src/core/ src/data/` 為空（PR-1～PR-4）。
4. **手機版響應式零退化**：`mobile-responsive.spec.ts`（`390×844` 與 `844×390`）全數通過。
5. **驗證全綠**：PR-1～PR-3 皆通過 `verify:l1` + L2 單元測試；PR-4 經人類核准更新 9 張 Golden Baselines 後，CI 5 大工作（含 `visual` 49/49）全綠。
