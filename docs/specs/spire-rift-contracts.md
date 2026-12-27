# 插單輕量 Spec：`Spire M7.x — 裂隙契約卡與本章進度條（方案 A）`

> **用途**：以貼合塔防爽遊（`ADR-003`）與極簡 4 節點架構的「裂隙契約卡（Encounter Draft）＋頂部橫向 7 格本章進度條」，取代目前借皮自《殺戮尖塔》但缺乏長線路線權衡的多層星座 DAG 畫面。
> - **狀態**：已核准（2026-12-26；回報改為決定性隨機抽取池，先做 PR-A 再做 PR-B）
> - **插入位置**：在 PR #176（`0d2b404`）之後、`Spire M8+` 之前；不延後既有主線
> - **QA 風險分級**：
>   - **PR-A（純 UI / CSS / 表現層切換）**：**輕量 QA**（觸及 `src/ui/spire-map.ts`、`src/style.css`，須跑 L5 桌面＋手機版面）
>   - **PR-B（全層解鎖 + 風險↔破格回報契約資料化）**：**完整 QA**（觸及 `src/core/`、`src/data/`、`tests/unit/`）

---

## 1. 為什麼現在做

PR #154 退役 `shrine`／`event`／`campfire` 後，現行 7 層 DAG 僅剩 `combat`／`elite`／`shop`／`boss` 4 種節點，且在 `ADR-003` 破格爽遊定案下缺少「繞開菁英保命」的張力，導致多層星座圖既打斷空間構築節奏、又沒有實質跨層規劃深度。改為 **「裂隙契約卡 + 橫向 7 格 Boss 進度條」** 可把視覺焦點還給六角星盤，同時讓每一層的 2–3 選 1 具備直覺可感的風險↔報酬賭注。

## 2. 範圍

- **範圍內**：
  - **PR-A（介面重鑄，零核心規則變動）**：
    - 移除 `src/ui/spire-map.ts` 的多層 SVG 星座連線圖，改為半透明浮於星盤之上的 **裂隙契約卡面板**（直接呈現本層可選 `2–3` 張契約卡；F7 Boss 層為單張章節 Boss 討伐卡）。
    - 頂部改為 **橫向 7 格本章進度條**（顯示 `F1..F7`、已完成勾選、當前層高亮、章節 Boss 名稱與圖示預告）。
    - 每張契約卡直觀展示：**節點類型徽章**（戰鬥／菁英／黑市／首領）、**軍團名稱與怪種陣型標籤**（如 `突擊`／`指揮官`）、**詞綴晶片**、**獎勵標籤**（金幣／寶石／石板／遺物）；維持 `#btn-spire-peek-board` 與 `[data-spire-node="<id>"]` 選擇器相容既有 E2E。
    - 支援桌機橫向 3 欄並排與手機直向（390px）單欄／緊湊卡片佈局，避免溢出或裁切。
    - `pendingExpansion`（Act 擴張三選一）與 Sculptor `pendingSculptorChoices` 維持原流程無縫嵌於同一浮層。
  - **PR-B（規則與賭注升級，資料驅動）**：
    - `generateSpireActGraph` 將相鄰層 `nextIds` 改為 **全連通至下一層所有節點**（保留 `nextIds` 欄位與 `spire-m5a-invariants` 軟鎖檢查相容，但玩家每層不再受舊邊線鎖死，固定可從本層全部契約中擇一，並確保 F4／F6 黑市必現）。
    - 新增 `src/data/spire.json` → `contracts` 陣列（經 `src/data/spire-schema.ts` Zod 驗證，並納入 `CONFIG_HASH`），定義可附加於非 Boss 戰鬥／菁英契約上的 **風險↔破格回報賭注**（初值見 §3）。
    - `SpireNode` 新增可選欄位 `contractId?: string`（向後相容既有存檔：無此欄位視為無賭注標準戰）。
    - 選擇含契約賭注的節點時，於該波 `waveDef` 套用風險修正，通關後於 `handleSpireWaveClear` 兌現破格獎勵（無傷與否皆發，除非契約明確標記）。
    - 契約卡 UI（`src/ui/spire-map.ts`）顯示賭注的風險紅徽章與回報金徽章。
    - Bot（`tests/bots/heuristic-driver.ts`）僅需微調節點評分權重以評估契約回報（不新增作弊資訊）。

- **範圍外（明確不做）**：
  - 不更動 **空間化多入口星門（方案 B）**。
  - 不新增 `shrine`／`event`／`campfire` 或刪牌／營地回血機制。
  - 不更動主線 Boss 本體、護衛、漏怪即死規則、無盡模式（PR-A1/A2）與 6 大學派數值。
  - 不刪除或破壞 `state.spire.graph` 與 `SELECT_SPIRE_NODE` 指令格式，確保舊存檔與 Replay 100% 相容。

## 3. 規則與數值（皆置於 `src/data/spire.json`）

新增鍵名 `contractRisks` 與 `contractRewards`（初值草案，待 PR-B 以 L3 平衡驗證）：
- **風險與回報解耦，於生成本層契約時以 `SeededRNG` 決定性隨機配對**，並在契約卡上**事前完整預告**（零盲抽運氣、高重玩變化）。

**風險池 `contractRisks`**：

| `id` | 名稱 | 適用類型 | 風險修正 |
| :--- | :--- | :--- | :--- |
| `rush_risk` | 急行 | `combat` / `elite` | 怪速 `+15%`（`speedMult: 1.15`） |
| `horde_risk` | 潮汐 | `combat` / `elite` | 怪血 `+18%`（`hpMult: 1.18`） |
| `affix_risk` | 試煉 | `combat` | 額外 `+1` 詞綴（上限 2–3，保留菁英 2 詞綴設計） |
| `bounty_risk` | 重甲懸賞 | `elite` | 怪血 `+12%`、`+8` 護甲（`armorBonus: 8`） |

**隨機破格回報池 `contractRewards`**：

| `id` | 標籤 | 通關額外獎勵（與菁英原遺物疊加） |
| :--- | :--- | :--- |
| `bonus_gold` | `+35G` | 金幣 `+35` |
| `bonus_reroll` | `+1 免費重骰` | `freeRerollsLeftThisMap +1` |
| `bonus_slate` | `+1 空間石板` | 隨機 1 張空間石板卡入地貌手牌 |
| `bonus_upgrade` | `低階塔升階` | 隨機 1 座最低階塔（T1–T6）升 1 階（無可升塔時改退 `+30G`） |
| `bonus_heal` | `+2 修復` | 回復 `2 HP`（滿血時改退 `+25G`） |

- **每層生成規則（PR-B）**：
  - `F1 (floor=0)`：維持 3 張標準 `combat`（無賭注，保新手前奏乾淨，不增加 Act 1 F1 暴斃）。
  - `F2–F3, F5`：固定 3 張（1 張穩健 `combat`、1 張帶賭注 `combat` 或 `elite`、1 張 `elite` 或帶賭注 `combat`），確保每層有「穩健 vs 貪婪」對比。
  - `F4, F6`：固定必含 1 張 `shop` 黑市契約（玩家永遠不會被邊線鎖死進不了黑市），其餘 2 張為戰鬥／菁英（至多 1 張帶賭注）。
  - `F7 (floor=6)`：單張章節 Boss 討伐卡（無賭注，維持現有 A10 Boss 詞綴規則）。
- **平手與重複規則**：同一層不出現重複 `riskId` 或 `rewardId`；`armorBonus` 與 `speedMult` / `hpMult` 僅作用於該波 `waveDef`，不污染其他層。

## 4. 邊界條件與失敗情境

- **舊存檔相容**：既有 `SPIRE_MAP` 存檔缺乏 `contractId` 時正常顯示與進入戰鬥（視同無賭注）。
- **重複進入與讀檔**：`contract` 回報只在 `handleSpireWaveClear` 結算一次（隨節點清除切換為 `SPIRE_MAP`/`REWARD`），存檔讀回不重複發放。
- **Act 1 F1**：不抽風險契約，避免開局只有 1–2 座塔時遇到高壓加速／加血賭注。
- **詞綴上限**：`carved_trial` 附加額外詞綴時去重並受上限 3 限制；若該池已無不重複詞綴則退回原詞綴數不報錯、不死迴圈。
- **無盡模式**：無盡模式不走 `SPIRE_MAP` 契約抽牌，完全不受影響。
- **軟鎖保護**：`spire-m5a-invariants.test.ts` 人為清空 `nextIds` 的軟鎖偵測維持有效；正常生成下每層 `f < 6` 每個節點 `nextIds` 皆含下一層所有節點 ID。
- **手機 390px 排版**：3 張契約卡可直向捲動或雙欄＋單欄不溢框，頂部 7 格進度條不折行爆版。

## 5. 驗收條件

- [ ] **（L1）** `tsc --noEmit`、`eslint .`、`vite build`、`verify-dist.mjs` 全過（PR-A & PR-B）。
- [ ] **（L2，PR-A）** 既有 78 支單元測試全過；`spire-map.ts` 保留 `#btn-spire-peek-board` 與 `[data-spire-node]` 屬性。
- [ ] **（L2，PR-B）** 新增 `tests/unit/spire-rift-contracts.test.ts`：驗證 Schema 合法性、確定性同 seed 一致、F1 無賭注、F4/F6 必有黑市、全層 `nextIds` 連通、每種 `contractId` 的風險修正套用與通關回報只發一次、舊無 `contractId` 存檔往返 Bit-exact。
- [ ] **（L3／L4，PR-B）** `test:balance`（N=200）與 `test:bot`（0 crash / 0 invariant violations / 0 softlocks）全過；確認 `test:balance:matrix --ascensions=0,5 --runs=20` 整體勝率未出現斷崖或軟鎖。
- [ ] **（L5，PR-A & PR-B）** Playwright 桌面＋手機（`mobile-responsive.spec.ts`）通過；若既有黃金截圖拍到舊 DAG 星座畫面，**須先經人類核准**後再更新基線。
- [ ] **人類試玩重點（Gate 5）**：
  1. 打完一層直接浮出 3 張契約卡、背景隱約看得到自己星盤迷宮的節奏感與資訊清晰度。
  2. 橫向 7 格本章進度條是否能一眼看懂「剩幾層打哪隻 Boss」。
  3. （PR-B）3 選 1 時是否真的會為了 `+35G` / `+1 石板` / `+1 重骰` 心動糾結，而不會覺得某張契約永遠無腦選或永遠不敢選。

## 6. 切片規劃

- **PR-A（預估正式程式碼約 220–320 行）**：純 UI 重鑄（`src/ui/spire-map.ts`、`src/style.css`）。獨立可合併、零核心風險、立刻可試玩新流程（若影響黃金截圖，同 PR 請人類核准刷新）。
- **PR-B（預估正式程式碼約 180–260 行）**：全層連通＋`spire.json` `contracts` 資料驅動＋賭注結算＋契約徽章 UI＋Bot 評分＋L2 測試。

## 7. 風險與回滾

- **是否變動 `CONFIG_HASH`**：PR-A **否**；PR-B **是**（新增 `spire.json` `contracts` 區塊，需跑 L3/L4 與六流派矩陣驗證）。
- **是否影響存檔相容性**：**否**（`contractId` 為可選欄位，沿用既有 `SpireNode` 與 `SELECT_SPIRE_NODE` 指令格式，可安全單獨回滾 PR-B 或 PR-A）。
- **視覺基線風險**：PR-A 會改變 `SPIRE_MAP` 階段的截圖外觀；依 `AGENTS.md` §5，絕不擅自覆寫 Golden Baselines，須在 CI 確認受影響截圖清單後交人類核准。
