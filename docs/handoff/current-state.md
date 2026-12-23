# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-23（目前分支 `feat/schools-red-yellow-pr-c`）
- **main 最新合併**：`001bd82 feat(ui,render): add 6-school 3x2 selector, fixture rendering, and aligned red/yellow portraits (PR-B) (#119)`
- **CONFIG_HASH**：`e1500c79`
- **L2 單元測試檔**：67 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#119 ui,render、#118 volt_conductor、#117 ember_mortar、#116 spec、#115 schools、#114 schools
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔・斷光紀），Track B。單一 Spire 2.0 運行態，4 大活躍流派：`tinker` / `prism_lens` / `prism_weaver` / `sculptor`（`resonance` 與舊 `mirror` 已退役取代）。
- **權威設計總表**：[`docs/design/spire-2-pillars.md`](../design/spire-2-pillars.md)（PR #93 合併；舊版 `02-gdd.md`、`04-balance-and-tuning.md`、`spire-of-prisms-blueprint.md`、`spire-2-0-master-spec.md` 已標記封存）。
- **已合併至 `main`（`98775f7`，PR #111）**：
  - **PR #79–#96**：《斷光紀》風格美術與 9 位章節 Boss、純路徑中繼點改制、10 張雙態石板、融合地形與反應全量接線、P1–P8 八大支柱總表（#93）、純原色零異常＋純 3 狀態（劇毒疊層／緩速／易傷）收斂（#94–#96）。
  - **PR #97–#99**：修復 `sculptor` 地形擊殺管線與 Bot 祭壇石板盲點、Boss 燒傷調至 `11.5%`（`S2R-S04` `13.5%`）、藍寶石與舊 `mirror` 調平。
  - **PR #100–#103**：**折光稜鏡師（`prism_lens`）取代鏡像對稱師** — Gate 2 Spec（#100）、核心與資料（#101）、雙渲染箭頭＋多段折線預覽＋桌面／手機免費旋轉（#102）、Bot 自動轉鏡尋優與 N=200 A0 71.5% 基準（#103）。
  - **PR #104–#105**：生成四大學派《斷光紀》風格立繪並套用至主畫面標題選單與戰鬥頂欄 HUD。
  - **PR #106–#110**：**全頁面極簡圖示化改版** — Gate 2 Spec（#106）、PR-1 圖示庫與各頁面（#107）、PR-2 HUD／操作面板／手牌／觸控確認列（#108）、PR-3 塔訊／背包／波次／彈窗／FTUE 脈衝（#109）、PR-4 視覺斷言與 9 張黃金截圖（#110）。
  - **PR #111**：收緊極簡化後過寬留白（桌面 `.sidebar` `340px → 276px`、空狀態單列折疊、`PLACE_5` 與鎖敵鈕單行化、彈窗與卡片網格收緊），並更新經人類核准的 7 張 L5 黃金截圖基線。

## 下一步唯一行動（Next Single Action）
- **人類試玩驗證新版極簡圖示化 UI（`web-playtest` / Gate 5）**：在桌機與手機直/橫向實際走一輪開局、放塔、折光轉鏡、戰鬥與彈窗流程，確認留白收緊後的可讀性與觸控手感；確認無問題後再決定是否啟動 **Spire M8+**（多語系／Steam／Web Demo／平衡校準）Spec。

## 已知風險與基線
- **現行 `CONFIG_HASH`**：`e1500c79`（`prism_lens` PR-C Bot A0 N=200 基準 `71.5%`；其餘三流派待依需求補跑 `N=200` 覆核）。
- **PR #111 驗證狀態**：`changes` / `verify`（L1/L2）/ `visual`（L5 9 張黃金截圖）/ `Cloudflare Pages` 全綠通過（`sim` 因純 UI/CSS/截圖變更而略過）。
- **L5 黃金截圖**：CI 已啟用 `CHECK_VISUAL_SNAPSHOTS=1`（9 張基線）；未經人類核准禁止 `--update-snapshots`。
- **歷史債**：Spire M2–M4（PR #5–#7）未經 Gate 2 Spec 即合併；`scripts/handoff.mjs` 需在有 `node_modules` 環境下執行（先前因未跑 `npm ci` 而誤報 `could not read CONFIG_HASH`）。
