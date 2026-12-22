# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-22（目前分支 `main`）
- **main 最新合併**：`ac720a3 chore(core,data,tests): remove retired checkpoint affix, cap, upgrade & overflow stubs (#91)`
- **CONFIG_HASH**：`e026a413`
- **L2 單元測試檔**：63 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#91 core,data,tests、#90 render,ui、#89 core、#88 spire、#87 spire,relics、#86 spire,ui
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔），Track B。單一 Spire 2.0 運行態，4 大活躍流派：`tinker` / `mirror` / `prism_weaver` / `sculptor`（`resonance` 已退役清除）。
- **已合併至 `main`（`ac720a3`，PR #91）**：
  - **PR #63–#71**：Refactor R5、Spire 2.0 E2E 與 9 張黃金截圖、四流派 Bot 策略拆分、Sculptor 免費建牆與選牌過濾。
  - **PR #79–#82**：《斷光紀》世界觀美術／文案統一，擴充至 9 位章節 Boss（每 Act 3 位，23 格不重複圖集）。
  - **PR #83–#88**：Sculptor 實玩修正、中繼點簡化為純路徑折返點（無上限、每 Act 固定 1 個、無詞綴／不可升階）、`地貌爐心` 提示與 `#mode-banner` 不遮擋排版、重做 `S2R-S03`（共振刻痕）與 `S2R-B02`（無盡日晷）、地形與融合角色分化（`lava`/`mire`/`vein`＋`magma_core`/`stasis_bog`/`steam_vent`）與 `slate_catalyze` 強化。
  - **PR #89（`22d5d3d`）**：石板・中繼點・地形・融合總體檢核心修正——禁止地貌卡（`lava`/`mire`/`vein`）覆蓋石牆、`previewSculptorWall` 擋石板並納入 `getActiveWarpPair`、補齊 **10 張可玩石板**（實作 `slate_rift_amp`、`slate_axis` 與 `slate_path_haste` 鄰環地貌 `+25%`）、`fusedTerrain` 多鄰格融合／`pruneOrphanFusions`／不變量驗證／`stasis_bog` 40% 緩速／事件觸發融合、`resolveTerrainReaction` 全量接線 `dealDamageToEnemy`＋`venom_flare` 濺射＋`astral_chain` 連鎖與視覺回饋、接線 `S2R-C08`/`S2R-C12`/`S2R-S04`/`S2R-S02`（單波蔓延＋波末清除）。
  - **PR #90（`fc0c6bf`）**：Canvas2D／PixiJS 融合地形幾何渲染、`renderer.ts` hover hint 與 `action-panel.ts`／`spire-map.ts` 文案同步、更新核准的 `mobile-touch/01-mobile-portrait-board.png` 基線（10 張石板池）。
  - **PR #91（`ac720a3`）**：徹底清除舊版中繼點詞綴、上限、升階、溢出存根與 `UPGRADE_CHECKPOINT`（`+37 / -309`，全專案零殘留）。

## 下一步唯一行動（Next Single Action）
- **PR #89–#91 後尚未重跑平衡抽檢**：先對四流派（特別是 `sculptor`，以及 `tinker` / `mirror` / `prism_weaver`）執行 A0 20 場模擬抽檢，確認 10 張石板、地形融合與 `S2R-C08`/`C12`/`S04`/`S02` 接線後的勝率與死亡層分佈，再決定是否微調數值或進行真人試玩。

## 已知風險與基線
- **上次抽檢紀錄（PR #89–#91 前，僅供對照）**：
  - `sculptor`（PR #88 後，A0 20 場）：`80.0%` (16/20) · `avgKills: 334.7` · `avgHpOnWin: 15.44` · 死因 `A2-F6: 2`、`A3-F6: 2`
  - `tinker`（PR #82 後，A0 20 場）：`80.0%` (16/20) · `avgKills: 342.55` · `avgHpOnWin: 15.88` · 死因 `A3-F6: 3`、`A3-F3: 1`
- **PR #91 驗證狀態**：`verify:l1` ✅、L2 `63/63` 檔 `298/298` 測試 ✅、L4 Fuzz `0` 崩潰／`0` 不變量違反、Heuristic `6/10` 勝 `0` 軟鎖 ✅、PR #90 `visual` `49/49` ✅。
- **L5 黃金截圖**：CI 已啟用 `CHECK_VISUAL_SNAPSHOTS=1`（9 張基線）；未經人類明確核准嚴禁 `--update-snapshots`。
- **歷史債**：Spire M2–M4（PR #5–#7）未經 Gate 2 Spec 即合併，後續可補寫事後 Spec；`docs/handoff/milestone-tracker.md` 可於需要時同步更新。
