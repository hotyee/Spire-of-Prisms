# 插單輕量 Spec：Spire 2.0 普通與菁英關結構重構（第三步-A）

> **狀態**：人類核准（2026-12-25）
> **對應項目**：難度與節奏重構第三步-A（強化普通戰與菁英戰的結構性考題，先於全域抽池／經濟／Ascension 數字調校）
> **插入位置**：PR #154（4 節點星盤瘦身）與 PR #155（Bot v2 與 6 流派矩陣）之後
> **QA 風險分級**：**完整 QA**（觸及 `src/core/**`、`src/data/**`、波次結構與詞綴規則，`CONFIG_HASH` 會變動）

---

## 1. 為什麼現在做

- PR #155 的 Bot v2 矩陣實測顯示（`CONFIG_HASH 5518e542`, `N=20/cell`）：目前 A0 平均 `97.5%`、A5 `84.2%`、A10 `72.5%`，且 `LkWin = 0.0`、Act 1 進 Act 2 率達 `85%–100%`。
- 單純堆血量或砍經濟會讓普通／菁英關依然像同一條長蛇，缺乏辨識度與策略解題感。
- 本批先從**結構面**一次落地 4 項零噁心增強，讓普通戰／菁英戰本身成為真正有意義的考題；待取得真實前後對比數據後，再進第三步-B 決定抽池／經濟／Ascension／流派數字微調。

---

## 2. 範圍

### 範圍內
1. **出怪陣型差異化**：重寫 `buildSpireWaveDef` 中 `surge`、`champion`、`vanguard`、`flank`、`steady` 的出怪間隔、延遲與先鋒血量倍率，拉開 5 種陣型的肉眼體感與戰術解法。
2. **菁英指揮官／雙頭目編制**：菁英戰固定帶 1 名指揮官級 `HERALD`（Act 1 `2.1×`、Act 2 `2.15×` baseHp）；Act 2–3 菁英戰於隊尾再配 1 名後排指揮官（Act 2 `CHANTER` `2.0×`、Act 3 `HERALD` `2.3×` baseHp），並將菁英小隊升級為 3 怪種聯動編制。
3. **詞綴修復與新增 2 個純策略詞綴**：
   - 修復 `rally`（振奮光環）在普通戰完全不觸發的空詞綴漏洞：改為所有菁英或非 `SPLITTER_MINI` 且 `enemy.id % 3 === 0` 死亡時觸發。
   - 修正 `rich`（金脈）：由 `hpMult: 1.1, armorBonus: 0` 改為 `hpMult: 1.2, armorBonus: 12`（保留 `+40%` 金幣回報）。
   - 新增 `synchronized`（齊步衝鋒）：非 Boss 波次每 3 隻為一組同拍齊發（組內間隔 `0.08s`）。
   - 新增 `heavy_leak`（重壓滲漏 +1傷）：非 Boss 波次漏怪傷害 `+1 HP`。
   - 提升普通戰詞綴出現率，且 Act 2+／A5+ 菁英固定帶 2 個不同詞綴（行為詞綴解鎖時保證至少 1 個行為詞綴）。
4. **軍團混編提前進場**：
   - Act 1 F3（`floor === 2`）起解鎖 `berserk_scout`、`aegis_swarm`、`regen_line`、`chanter_aegis`。
   - 升級 Act 1–2 菁英池與 Act 2–3 普通池為 3 怪種混編軍團（新增 `chanter_charge`、`regen_jammer`、`unstoppable_choir`、`shell_jammer_swarm`）。

### 範圍外（明確不做）
- 不調整 Spire 2.0 抽池機率（`src/core/spire2.ts`）、經濟常數（`src/data/economy.json`）、Ascension 1–10 定義（`src/data/meta.json`）與 6 流派倍率（`src/core/schools.ts`）——留待第三步-B。
- **嚴禁任何噁心機制**：不加鎖塔、不加腐化格／不可建造格、不加隨機遺物剝奪、不加逆向行軍。
- 不動渲染、UI 排版與 L5 黃金截圖基線。

---

## 3. 關鍵數值與檔案

- `src/core/types.ts`：`SpireAffixId` 新增 `'synchronized' | 'heavy_leak'`。
- `src/data/spire-encounters-schema.ts`：`AffixIdSchema` 同步新增 `'synchronized' | 'heavy_leak'`。
- `src/data/spire-encounters.json`：更新 `rich`、新增 `synchronized`／`heavy_leak`（共 14 詞綴）、調整 4 個 Act 1 軍團 `minFloor: 2`、升級菁英與 `prism_carapace` 軍團並新增 4 個 3 怪種混編軍團。
- `src/core/spire.ts`：`buildSpireWaveDef` 與 `generateSpireActGraph` 實作陣型差異化、基礎數量與副怪調整、菁英單／雙指揮官、詞綴機率與雙詞綴必含行為詞綴邏輯；保留 `champion`／`surge` 前兩組不變量及 A0 Act 1 F1–F3 不出現行為詞綴的門檻。
- `src/core/combat.ts`：修復 `rally` 普通戰觸發條件。
- `src/core/waves.ts`：實作 `synchronized` 3 隻齊發排程與 `heavy_leak` 非 Boss 漏怪 `+1 HP`。

---

## 4. 驗收條件

- [ ] （L1）`npm run verify:l1` 全綠。
- [ ] （L2）`npm run test:unit` 全綠；新增 `tests/unit/spire-encounter-overhaul.test.ts` 覆蓋陣型、菁英單／雙指揮官、`rally`／`rich`／`synchronized`／`heavy_leak`、Act 2–3 菁英雙詞綴、軍團混編提前解鎖。
- [ ] （L3）`npm run test:balance`（A0 `N=200`, `monkey = 0%`）與 `npm run test:balance:matrix -- --runs=20 --seed=42 --ascensions=0,5,10` 完成，產出與 PR #155 的完整前後對比。
- [ ] （L4）`npm run test:bot` PASS（0 崩潰／0 不變量違反／0 軟鎖）。
- [ ] （Gate 5 人類試玩重點）：
  1. `surge` / `champion` / `flank` / `vanguard` 是否肉眼就能看出差異並需要調整塔位／目標優先級。
  2. 菁英戰的單／雙指揮官＋3 怪種混編是否有明確壓迫感與戰術辨識度。
  3. Act 1 F3 起是否開始感受到七色軟剋制與 `rally`/`rich`/`synchronized`/`heavy_leak` 詞綴的變化。

---

## 5. 切片規劃

- 預估正式程式碼增刪：約 `120–160` 行（遠低於 600 行軟上限，單一 PR 完成）。

---

## 6. 風險與回滾

- 是否變動 `CONFIG_HASH`：**是**（修改 `spire-encounters.json` 與波次／詞綴規則）。
- 是否影響存檔相容性：**否**（不改 `GameState` 欄位結構，既有存檔可直接讀取）。
- 若 Step 3A 單獨上線導致 A0 勝率跌破 `35%`，先停下並回報實測數據再調整。
