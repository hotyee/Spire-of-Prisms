# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-24（目前分支 `feat/slate-terrain-overhaul-pr1`）
- **main 最新合併**：`05f06dc fix(spire): block all extra checkpoint sources (market, campfire, events, drafts) (#143)`
- **CONFIG_HASH**：`9be4898d`
- **L2 單元測試檔**：70 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#143 spire、#142 spire、#141 combat、#139 spire、#138 render、#137 spire
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔・斷光紀），Track B。單一 Spire 2.0 運行態，6 大活躍流派：`tinker` / `ember_mortar`（紅）/ `volt_conductor`（黃）/ `prism_lens`（藍）/ `prism_weaver` / `sculptor`（`resonance` 與舊 `mirror` 已退役取代）。
- **權威設計總表**：[`docs/design/spire-2-pillars.md`](../design/spire-2-pillars.md)（PR #93 合併）；本次重構規格見 [`docs/specs/slate-terrain-overhaul.md`](../specs/slate-terrain-overhaul.md)。
- **最近完成（已合併至 `main` `05f06dc`）**：
  - **PR #139–#142**：輔助槽自動隨階級開放（T3 一格／T4+ 兩格）、統一七色寶石全命中異常系統（紅燃／黃停／藍緩／橙易／紫破／綠毒／白全吃）與 Inspector 狀態標籤。
  - **PR #143**：封鎖所有額外中繼點來源（黑市／營地／事件／抽池），鎖定固定 4 個（Act 1:1 / Act 2:+1 / Act 3:+2）。
- **本分支（`feat/slate-terrain-overhaul-pr1`）**：
  - 完成 **石板 × 地形 × 刻紋師大重構 PR-1（Core/Data/Spec/單測）**：移除 4 條隱形跨地形反應（R1）；統一全 6 流派二階融合地形效果與 `mire` 緩速（無雙重減速）；路徑石板去重（異常共鳴／毒燃雙催化＋濺射／破甲＋二次碎甲）；`slate_purity` 限純單色塔；刻紋師三碑差異化（脈動碑／擴散碑／樞紐碑）與 `slate_rift_amp` 上限 `8`；`ancient_prism` 移出非 `prism_lens` 通用抽池並修復放置清場 bug；自 `TerraformCardKind` 與 `spire.json` 移除退役 `chasm`；新增 `previewTerrainFusion` 與 `getSlateDisplayForSchool`。

## 下一步唯一行動（Next Single Action）
- **PR-1 獨立 QA（完整 QA）與合併後，開做 PR-2（融合預覽高亮 UI＋流派過濾文案顯示）**；PR-3 負責 Bot 融合擺位升級與 6 流派 N=200/N=1,000 平衡校準。

## 已知風險與基線
- **現行 `CONFIG_HASH`（PR-1 分支）**：`9be4898d`（L3 `N=200 strict` ✅ 勝率 **75.5%**；L4 Bot ✅ PASS；L2 70/70 檔 354/354 ✅）。
- **L5 黃金截圖**：CI 已啟用 `CHECK_VISUAL_SNAPSHOTS=1`；未經人類核准禁止 `--update-snapshots`。
- **中長期結構債**：`src/style.css`（~3.8k 行）、`src/core/combat.ts`（~2.7k 行）、`src/render/pixi-renderer.ts`（~2.3k 行）已偏肥大，建議後續修改時順手依職責拆分。
- **歷史債**：Spire M2–M4（PR #5–#7）未經 Gate 2 Spec 即合併。
