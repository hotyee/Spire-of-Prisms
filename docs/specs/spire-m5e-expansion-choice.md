# Gate 2 Spec：`Spire M5-E — 星盤擴張方式由玩家選擇（Act 1→2、Act 2→3）`

- **狀態**：草案（待人類 Gate 2 核准）
- **所屬里程碑**：Spire M5-E（建議切 **M5-E1 核心＋Bot＋L3**／**M5-E2 UI＋E2E** 兩個 PR）
- **QA 風險分級**：**完整 QA**（觸及 `src/core/**`、存檔格式、L3 平衡；`CONFIG_HASH` 預期變動並重新鎖定）
- **對應分支**：`feat/spire-m5e1-expansion-core`／`feat/spire-m5e2-expansion-ui`

## 1. 問題（來自人類試玩回饋）

現行 `expandSpireBoardToAct`（`src/core/spire.ts`）只是把外環 `void → empty`，起點固定 `(2,6)`、終點固定 `(12,6)`：
1. 外環變成可走區，敵人可**繞過整座已建好的迷宮**（起終點恰在 Act 1 邊緣），舊迷宮被破壞或失效。
2. 起終點不變，新增空間只能「額外繞路」，缺乏明確用途、難以利用。

## 2. 方案：每次 Boss 後由玩家三選一

Act 1/2 Boss 通關後（`expandSpireBoardToAct` 前）進入 **擴張抉擇**，玩家選一種擴張模式，之後才進下一 Act 路線圖：

| 模式 | 效果 | 定位 |
| :--- | :--- | :--- |
| **A. 延伸航道（Extend）** | 起點與終點同時**外移到新邊界同列**（Act 2：`(1,6)→(13,6)`；Act 3：`(0,6)→(14,6)`）；舊起終點格變為一般可建地。外環開放可走。原迷宮成為路徑**中段**，無法被繞過。 | 路徑變長、迷宮更大 |
| **B. 高台環（Plateau Ring）** | 起終點**不變**；外環全部生成為既有 `plateau`（`elevation +1`，敵不可走、可蓋塔、享高地加成）。迷宮完全不受影響。 | 零風險塔位暴增、輸出導向 |
| **C. 單側延伸（Split）** | 只把**終點**外移到新邊界；起點側外環生成為 `plateau`，終點側外環開放可走。 | 折衷：路徑只加長一半、仍多一圈塔位 |

- 首次抉擇（Act 1→2）與第二次（Act 2→3）**各自獨立選擇**，可組合（例：先 B 後 A）。
- 預設／Bot：預設選項為 **B**（對既有存檔與 Bot 最安全）。

## 3. 範圍

### M5-E1（核心＋Bot＋L3）
1. `src/core/spire.ts`：新增 `ExpansionMode = 'extend' | 'plateau' | 'split'`；`expandSpireBoardToAct(state, nextAct, mode)` 依模式處理外環 tiles、`state.map.start/goal`（需可序列化、起終點移動後 `recomputePath`）。
2. `GameState.spire` 新增 `pendingExpansion?: { toAct: 2 | 3 }` 與 `expansionHistory: ExpansionMode[]`；新增 `Command`：`CHOOSE_SPIRE_EXPANSION { mode }`。Boss 通關後設 `pendingExpansion`、**阻擋選路直到選完**（保留 phase 為 `SPIRE_MAP`，不新增 phase）。
3. 路徑保證：模式 A／C 新起點與舊起點同列相鄰，舊起終點格不得有塔／牆；擴張前後 `findFullPath` 必須成立，否則自動退回 B。
4. 舊存檔相容：缺 `pendingExpansion` 視為無；讀到已完成的 Act 2/3 存檔維持現狀。
5. `src/data/spire.json`＋Zod：三模式名稱／說明文案資料化。
6. Bot（L4 Heuristic／Fuzz）：Heuristic 預設選 B；Fuzz 隨機選；新增不變量（起終點在 active bounds 內、plateau 環不可走、`pendingExpansion` 期間禁止選路）。
7. L3：重跑 N=200 並於 Spec 附錄記錄 `CONFIG_HASH`、勝率；若偏離 `45%–60%` 則在本 Spec 範圍內微調（不放寬門檻）。

### M5-E2（UI＋E2E）
1. 擴張抉擇 Modal（三卡：圖示＋前後預覽小地圖＋一句話說明；手機直向可用）。
2. 星盤渲染：起終點新位置標記、`plateau` 環沿用既有高台樣式；沿用 M5-D2 橫幅。
3. Playwright：Boss 後出現 Modal、三模式各選一次、手機版不溢位。

### 範圍外
- 不新增敵人／寶石／遺物；不做 Act 內多次擴張；不改 Boss 與路線圖 DAG。

## 4. 驗收條件
- [ ] L1、L2（含新單元測試：三模式 × Act 2/3、路徑保證、存檔往返 Bit-exact、舊存檔相容）
- [ ] L3 `test:balance:strict` N=200 通過（A0 勝率 `45%–60%`、五色極差 `≤ 12%`）
- [ ] L4 Fuzz/Heuristic 0 軟鎖、新不變量 0 違規
- [ ] L5 桌面＋手機（M5-E2）
- [ ] 正式碼每個 PR ≤ 600 行
- [ ] Gate 5 重點：① 三模式實際打一次，確認舊迷宮不被繞過（A／C）或完全保留（B）；② 新空間是否「好用」。

## 5. 風險與回滾
- `CONFIG_HASH` 預期變動（新增 `spire.json` 欄位＋可能微調）；回滾為 revert E1／E2 PR。
- 風險：模式 A 路徑過長使勝率下降；以 L3 驗證，必要時微調 Act 血量曲線。
- 與 PR #16（M5-D2 動態 BGM／橫幅）互不衝突，橫幅文案在 E2 依所選模式微調。
