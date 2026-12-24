# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-24（目前分支 `fix/volt-tower-proactive-pylon-relay`）
- **main 最新合併**：`9f9c339 feat(spire): streamline slates & terrains, elevate towers with plateau, fix reaction CD (#135)`
- **CONFIG_HASH**：`e1500c79`
- **L2 單元測試檔**：68 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#135 spire、#134 spire、#133 spire2、#132 render,core、#131 render、#130 render
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔・斷光紀），Track B。單一 Spire 2.0 運行態，6 大活躍流派：`tinker` / `ember_mortar`（紅）/ `volt_conductor`（黃）/ `prism_lens`（藍）/ `prism_weaver` / `sculptor`（`resonance` 與舊 `mirror` 已退役取代）。
- **權威設計總表**：[`docs/design/spire-2-pillars.md`](../design/spire-2-pillars.md)（PR #93 合併；舊版 `02-gdd.md`、`04-balance-and-tuning.md`、`spire-of-prisms-blueprint.md`、`spire-2-0-master-spec.md` 已標記封存）。
- **已合併至 `main`（`bf64bf3`，PR #124）**：
  - **PR #79–#111**：《斷光紀》美術與 9 位 Boss、純路徑中繼點、10 張雙態石板、P1–P8 支柱總表、純原色零異常＋3 狀態（劇毒／緩速／易傷）、`prism_lens` 折光稜鏡師、四大學派立繪與全頁面極簡圖示化改版＋留白收緊。
  - **PR #113–#115**：`prism_lens` 改為藍寶石權重 `×2.0`、重繪四學派辨識度立繪並統一瞳孔對齊 `(180, 191.9)`。
  - **PR #116–#120**：新增紅／黃單色流派 **`ember_mortar`（爐心迫砲）** 與 **`volt_conductor`（伏特導樞）**（Gate 2 Spec、Core/Data、6 學派 `3×2` 選單與雙渲染、立繪、Bot 策略與 `run-balance.ts` 參數白名單修正）。
  - **PR #121–#124**：修正 `AGENTS.md` / `spire.ts` 過時棋盤尺寸描述（`21×21` / `r=5` 擴張）、修復首頁學派彈窗捲動鎖死與手機立繪裁切、移除星圖上方誤導的 `.orbital-gates-strip`。

## 下一步唯一行動（Next Single Action）
- **審核並合併本清理 PR 後，進行手機與桌機試玩確認（Gate 5）**：確認 6 學派彈窗（#122–#123）、乾淨星圖（#124）與 `s2e_astrolabe_rewriter` 新效果（獲得 1 張隨機石板卡）；後續可依需求微調 `ember_mortar`（A0 `89.5%` 偏高）與 `prism_lens`（`59.0%`）。

## 已知風險與基線
- **現行 `CONFIG_HASH`**：`e1500c79`
- **6 學派 A0 平衡基線（`N=200`, `seed=42`）**：`ember_mortar` **89.5%**、`tinker` **76.5%**、`volt_conductor` **62.0%**、`prism_lens` **59.0%**（零崩潰、零不變量違規、零軟鎖、零非 Boss 死亡；`ember_mortar` 偏強可考慮將 `EMBER_MORTAR_CRUCIBLE_BONUS` 由 `0.30` 調降至 `0.15`）。
- **L5 黃金截圖**：CI 已啟用 `CHECK_VISUAL_SNAPSHOTS=1`；未經人類核准禁止 `--update-snapshots`。
- **中長期結構債**：`src/style.css`（~3.8k 行）、`src/core/combat.ts`（~2.7k 行）、`src/render/pixi-renderer.ts`（~2.3k 行）已偏肥大，建議後續修改時順手依職責拆分。
- **歷史債**：Spire M2–M4（PR #5–#7）未經 Gate 2 Spec 即合併。
