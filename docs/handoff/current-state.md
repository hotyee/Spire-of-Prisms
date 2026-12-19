# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-19（目前分支 `feat/spire-m5e1-hex-board`）
- **main 最新合併**：`64b6fbd docs(spec): Spire M5-E 六邊形星盤＋玩家選擇式擴張（草案，待 Gate 2） (#17)`
- **CONFIG_HASH**：`3e4b4752`
- **L2 單元測試檔**：34 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#17 spec、#16 m5d2、#15 m5d1、#14 m5c、#13 m5b2、#12 m5b1
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔），Track B。由 Hex Gem TD 引擎分叉，里程碑自 Spire M1 起重新計算（見 `milestone-tracker.md`）。
- **已合併**：Spire M1～M4.1（#5～#7、#10～#11）、文件同步（#8）、Spire M5-A（#9）、Spire M5-B1（#12）、Spire M5-B2（#13，`CONFIG_HASH 3e4b4752`）、Spire M5-C（#14，`spire.json` 資料驅動化）、Spire M5-D1（#15，FTUE＋色盲符號輔助）、Dependabot #1/#2/#3（vite 8）。
- **本 PR（Spire M5-E1，完整 QA）**：分支 `feat/spire-m5e1-hex-board`，Spec `docs/specs/spire-m5e-expansion-choice.md`（已核准）。星盤改為 r=5 正六邊形（91 格）置於 21×21 座標網格（中心 offset `(10,10)`），入口＝形狀最左上邊界格、出口＝最右下邊界格（`computeSpireGates`，投影 `q+2r`）；Act 轉換暫以全周環 r=6/7 外移大門（E2 改為玩家選擇）；`MapDef.view` 讓渲染鏡頭貼合六邊形；`SAVE_FORMAT_VERSION 2`（舊存檔作廢，提示文案更新）；新增大門不變量與 `tests/unit/spire-m5e1-hex-board.test.ts`；舊測試以 `tests/helpers/spire-coords.ts` 平移座標（斷言未削弱）。`CONFIG_HASH` 仍 `3e4b4752`（未動 `src/data/**`）。

## 下一步唯一行動（Next Single Action）
- M5-E1 合併後推進 **M5-E2（擴張形狀池＋抉擇指令＋額外五選一＋Bot／不變量）**；人類需核准 L5 黃金截圖基線更新（六邊形變更）。

## 已知風險
- **Spire M5-B2 鎖定平衡（N=200，A0 建築師，`CONFIG_HASH 3e4b4752`）**：`test:balance:strict` **PASSED ✅**（勝率 **`50.0%`**、`monkey: 0%`、五色極差 **`9.76%`**［紅 `51.1%`／藍 `47.1%`／黃 `46.3%`／綠 `48.7%`／紫 `56.1%`］、最高遺物 `RL-15 69.12%`）。
- **4 領主 × `A0 / A5 / A10` 矩陣（各 N=20）**：`architect 75/50/20%`、`alchemist 55/55/30%`、`geometer 45/40/25%`、`gambler 70/45/50%`。
- Spire M2–M4（PR #5–#7）沒有經 Gate 2 Spec 即合併；後續可補寫事後 Spec。
- **Spire M5-E1 六邊形星盤（N=200，A0 建築師，`CONFIG_HASH 3e4b4752` 未變）**：`test:balance:strict` **PASSED ✅**（勝率 `52.5%`、`monkey: 0%`、五色極差 `7.17%`、`avgHpOnWin 14.85`）；L4 Bot 0 軟鎖／0 不變量違規。入口→出口距離 `2r`（Act 1 = 10），與舊矩形相當，故 E3 預期僅需確認。
- **L5 未驗證**：六邊形改變畫面與座標，CI `visual` 黃金截圖可能失敗；基線更新須人類核准（不自行 `--update-snapshots`），主要 UI 調整留待 E4。
