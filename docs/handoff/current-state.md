# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-21（目前分支 `docs/learn-and-handoff-update`）
- **main 最新合併**：`d0bb300 fix(sculptor): block tower-only slates/cards and add free PREP maze walls (#71)`
- **CONFIG_HASH**：`3e4b4752`
- **L2 單元測試檔**：52 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#71 sculptor、#70 bots、#69 ui、#68 visual、#67 e2e、#66 ui
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔），Track B。單一 Spire 2.0 運行態，4 大活躍流派：`tinker` / `mirror` / `prism_weaver` / `sculptor`（`resonance` 已退役清除）。
- **已合併至 `main`（`d0bb300`）**：
  - **PR #63–#64**：Refactor R5 共用折光染色 helper、清除 `LEGACY_LORD_TO_SCHOOL` 與 `'resonance'` 型別。
  - **PR #65–#69**：移除 `startNewRun` 並重寫全 E2E 為 Spire 2.0（49/49 green）、CI 啟用 `CHECK_VISUAL_SNAPSHOTS=1`（9 張黃金截圖）、修正 390px 手機直向 `.ftue-guide` 遮擋與 `.hud-pills` 截斷。
  - **PR #70**：拆分四流派 Bot 策略至 `tests/bots/strategies/` 並加入機制指標（`echoTowers`、`mixedColorTowers`、`refractionTowers`、`fusedTerrainCount`）；順手修補 L3 200 場（`seed=411830`）抓到的 `tower-on-mire` 地形不變量。
  - **PR #71**：封堵 Sculptor 抽到純塔石板／地貌卡／事件全部漏口（含 `spire.ts` 開局 `schoolId` 賦值順序 bug），並新增每波 `PREP` 4 格免費建牆造迷宮（`PLACE_SCULPTOR_WALL`）。
- **本 PR**：新增 `.agents/rules/spire-dev-lessons.md` 沉澱 PR #55–#71 實戰護欄，並同步更新 `docs/handoff/`。

## 下一步唯一行動（Next Single Action）
- 開啟四流派平衡調校 PR：優先強化 `sculptor` 前期零寶石傷害（讓 `A1-F7` 穩定過關），並同步檢視 `S2R-B02`（200 場樣本勝率 `96%`）與 `tinker` / `mirror` / `prism_weaver` 的 `A3-F7` 尾王壓線比例。

## 已知風險
- **最新四流派 A0 基線（`N=20, seed=42, --spire2`，`tests/bots/strategies/`）**：
  - `tinker`：`60%` (12/20) · `20.60F` · kills `300.3` · mixed `4.0` / refr `4.0` · 主要死因 `A3-F7: 8`
  - `mirror`：`65%` (13/20) · `19.60F` · kills `281.4` · echo `7.3` / mixed `1.95` · 主要死因 `A3-F7: 5`
  - `prism_weaver`：`55%` (11/20) · `20.55F` · kills `301.5` · mixed `7.05` / refr `6.9` · 主要死因 `A3-F7: 9`
  - `sculptor`：PR #70 基線 `0%` (`7.05F`, kills `3.2`, `A1-F7: 17`) → PR #71 補免費建牆後 **`10%` (2/20)** (`10.45F`, kills `7.0`, tf `26.0`, fused `3.5`, `A1-F7: 9`)
- **預設 200 場 L3（`npm run test:balance`，`architect` A0）**：`winRatePct: 85%`、`monkeyWinRatePct: 0%`、0 不變量違規；但 `S2R-B02` 樣本勝率達 `96%`，後續調平衡須檢視。
- **L5 黃金截圖**：CI 已啟用 `CHECK_VISUAL_SNAPSHOTS=1`（9 張基線）；未經人類核准禁止 `--update-snapshots`。
- **歷史債**：Spire M2–M4（PR #5–#7）沒有經 Gate 2 Spec 即合併，後續可補寫事後 Spec。
