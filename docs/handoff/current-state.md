# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-25（目前分支 `feat/spire2-ascension-rework`）
- **main 最新合併**：`3f54b06 feat(render): pack CHANTER & PRISM_SHELL sprites and add color-counter overlays (PR-B) (#152)`
- **CONFIG_HASH**：`97650799`
- **L2 單元測試檔**：74 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#152 render、#151 spire、#150 spire、#149 spire、#148 spire、#147 bots
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔・斷光紀），Track B。單一 Spire 2.0 運行態，6 大活躍流派：`tinker` / `ember_mortar`（紅）/ `volt_conductor`（黃）/ `prism_lens`（藍）/ `prism_weaver` / `sculptor`。
- **權威設計總表**：[`docs/design/spire-2-pillars.md`](../design/spire-2-pillars.md)；本批插單 Spec：[`docs/specs/spire-ascension-rework.md`](../specs/spire-ascension-rework.md)。
- **已合併 PR #148（`0965d3a`）**：徹底清除 Spire 退役地形系統、重製 `S2R-B02` 為石板強化（L1–L5 CI 全綠）。
- **已合併 PR #149（`12a8407`）**：Spire 中繼點發放節奏改為 **`2 / 1 / 1`**（總計 4 顆，零其他來源）。
- **已合併 PR #150（`8bdb68d`）**：#2 方案 A（連續 7 層/章）與 Spire 2.0 凍結／`RL-18`／過時文案清理。
- **已合併 PR #151（`be9b94d`）**：#3 PR-A 七色軟剋制深化、`CHANTER`／`PRISM_SHELL`、2 詞綴、3 軍團、坡度校準（`68%` / 色差 `4.32%`），並補齊 PR #149 核准黃金截圖與刻紋師 E2E。
- **已合併 PR #152（`3f54b06`）**：#3 PR-B 打包 `CHANTER`／`PRISM_SHELL` 立繪進 `enemies-atlas.webp`，並補齊 PixiJS／Canvas2D 四種專屬狀態視覺疊加層（L1/L2/L5 CI 全綠）。
- **本分支（`feat/spire2-ascension-rework`，#1，待 Gate 4 完整 QA）**：
  - 拔除 `buildSpireWaveDef` 隱藏 `1 + asc * 0.08` 雙重疊乘，所有血量倍率集中於 `startWave` 與 UI 完全一致（WYSIWYG）。
  - 全面重做 A1–A10 對齊 Spire 2.0：A1 `+12% HP`、A2 菁英 `+1 HERALD`（排除 Boss）、A3 營地回血 `5→3`、A4 黑市 `+20%`、A5 普通戰詞綴率 `+20%` 且 Act 1 F1 開放行為詞綴、A6 敵速 `+8%`／衝鋒上限 `100%`、A7 開局 HP `15→12`、A8 Boss 護甲 `+15`／黃停頓免疫 `4s→6s`（P3 `7.5s`）／石板位移上限 `2→1`、A9 重骰 `15→20G`＋過關金幣 `-10%`、A10 血量再 `+15%`（合計 `+28.8%`）＋每章 Boss 帶 1 戰鬥詞綴＋Act 3 Boss 自帶 1 `HERALD`。
  - A0 維持 **100% Bit-exact**（`68%` / 色差 `4.32%`）；實測階梯 **A0 `68%` → A5 `64%` → A10 `35%`**。

## 下一步唯一行動（Next Single Action）
- **審核並合併 `#1`（`feat/spire2-ascension-rework`，完整 QA）**；本輪規劃的 **#2 → #3 → #1** 全數完成後，可視試玩回饋調整 A5 藍色表現（`44.8%`）與 A10 Act 1 Boss 壓力，或推進 M8+ 草案。

## 已知風險與基線
- **現行 `CONFIG_HASH`**：`97650799`（A0 `N=200` `68%` / 色差 `4.32%`；A5 `N=100` `64%`；A10 `N=100` `35%`）。
- **本分支驗證摘要**：L1 `verify:l1` ✅／L2 `74/74` 檔 `366/366` 通過 ✅／L3 A0 `68%` ✅（A5 `64%`, A10 `35%`）／L4 `bots` PASS ✅（0 軟鎖／0 崩潰）。
- **L5 黃金截圖**：CI 已啟用 `CHECK_VISUAL_SNAPSHOTS=1`，未經人類核准禁止 `--update-snapshots`。
- **中長期結構債**：`src/style.css`、`src/core/combat.ts`、`src/render/pixi-renderer.ts` 偏肥大。
- **歷史債**：Spire M2–M4（PR #5–#7）未經 Gate 2 Spec 即合併。
