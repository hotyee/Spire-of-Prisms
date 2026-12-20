# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-20（目前分支 `feat/spire-2-0-m9c-events-market-campfire-landmarks`）
- **main 最新合併**：`479bf8e feat(spire2-m9b): 20 school-specific relics core (4 schools x 5) (#41)`
- **CONFIG_HASH**：`3e4b4752`
- **L2 單元測試檔**：49 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#41 spire2-m9b、#40 spire2-m9a、#39 spire2-m8c、#38 spire2-m8b、#37 spire2-m8a、#36 spec
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔），Track B。由 Hex Gem TD 引擎分叉，里程碑自 Spire M1 起重新計算（見 `milestone-tracker.md`）。
- **已合併**：Spire M1～M4.1（#5～#7、#10～#11）、文件同步（#8）、Spire M5-A（#9）、Spire M5-B1（#12）、Spire M5-B2（#13，`CONFIG_HASH 3e4b4752`）、Spire M5-C（#14，`spire.json` 資料驅動化）、Spire M5-D1（#15，FTUE＋色盲符號輔助）、Dependabot #1/#2/#3（vite 8）。
- **本 PR（Spire 2.0 M9-C，完整 QA：12 動態事件、黑市服務、營地 4 選 1 與擴張古地標）**：分支 `feat/spire-2-0-m9c-events-market-campfire-landmarks`，Spec [`docs/specs/spire-2-0-master-spec.md`](../specs/spire-2-0-master-spec.md)。新增 [`src/data/spire-v2-events.json`](../../src/data/spire-v2-events.json)（8 通用＋4 學派高光）、擴充 Zod Schema [`spire-v2-schema.ts`](../../src/data/spire-v2-schema.ts)，並新增 [`src/core/spire2-events.ts`](../../src/core/spire2-events.ts)（學派事件權重 ×3、12 事件解算、黑市複製／升級／清除 3 項服務、營地 4 選 1 含 `S2R-B01`/`S2R-C06` 連動，以及 `spawnExpansionLandmarks`）。新增 `tests/unit/spire-2-0-m9c.test.ts`。未更動舊 `src/data/*.json`，`CONFIG_HASH 3e4b4752` 不變。

## 下一步唯一行動（Next Single Action）
- M9-C 合併後推進 **M10（接線 UI：外環命運星門、彈性熔解鈕、地貌爐心面板、Boss 試煉與四學派 L3 平衡重鎖）**。

## 已知風險
- **Spire M5-B2 鎖定平衡（N=200，A0 建築師，`CONFIG_HASH 3e4b4752`）**：`test:balance:strict` **PASSED ✅**（勝率 **`50.0%`**、`monkey: 0%`、五色極差 **`9.76%`**［紅 `51.1%`／藍 `47.1%`／黃 `46.3%`／綠 `48.7%`／紫 `56.1%`］、最高遺物 `RL-15 69.12%`）。
- **4 領主 × `A0 / A5 / A10` 矩陣（各 N=20）**：`architect 75/50/20%`、`alchemist 55/55/30%`、`geometer 45/40/25%`、`gambler 70/45/50%`。
- Spire M2–M4（PR #5–#7）沒有經 Gate 2 Spec 即合併；後續可補寫事後 Spec。
- **Spire M5-E1 六邊形星盤（N=200，A0 建築師，`CONFIG_HASH 3e4b4752` 未變）**：`test:balance:strict` **PASSED ✅**（勝率 `52.5%`、`monkey: 0%`、五色極差 `7.17%`、`avgHpOnWin 14.85`）；L4 Bot 0 軟鎖／0 不變量違規。入口→出口距離 `2r`（Act 1 = 10），與舊矩形相當，故 E3 預期僅需確認。
- **Spire M5-E2 擴張系統（N=200，A0）**：`test:balance`（CI 門檻）PASSED（勝率 `53.5%`、monkey 0%、maxRelic `73.61%`）；但 `test:balance:strict` **FAILED**：五色極差 `15.96% > 12%`（黃 42.86% vs 紫 58.82%）——由 Bot 擴張選擇造成的色別偏差，留待 **E3** 調整，不放寬門檻。L4 Bot 0 崩潰／0 不變量違規／0 軟鎖。
- **Spire M5-E3 平衡確認（N=1000，A0）**：`test:balance:1000` STRICT PASSED ✅（勝率 `57.4%`、五色極差 `8.39%`、maxRelic `77.88%`）；上列 N=200 strict 色差為雜訊。
- **L5 未驗證**：六邊形改變畫面與座標，CI `visual` 黃金截圖可能失敗；基線更新須人類核准（不自行 `--update-snapshots`），主要 UI 調整留待 E4。
