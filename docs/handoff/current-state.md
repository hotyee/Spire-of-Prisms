# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-20（目前分支 `fix/spire2-quant-validation-and-p0`）
- **main 最新合併**：`15c2e96 feat(spire2): M14 audit polish — fix 21-floor & 4-tier pool labels, wire 7 remaining relics (#49)`
- **CONFIG_HASH**：`3e4b4752`
- **L2 單元測試檔**：56 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#49 spire2、#48 spire2、#47 spire2、#46 spire2、#45 spire2、#44 spire2-m10b
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔），Track B。由 Hex Gem TD 引擎分叉，里程碑自 Spire M1 起重新計算（見 `milestone-tracker.md`）。
- **已合併**：Spire M1～M7（#5～#35）、Spire 2.0 M8～M14＋試玩修復（#36～#49，`main` `15c2e96`）。
- **本 PR（Spire 2.0 M15，完整 QA）**：分支 `fix/spire2-quant-validation-and-p0`。修復 3 個真實 P0 不變量 Bug（`S2R-C03` 擴張 3/4 選項、動態中繼點上限、`mirror` 虛影牆覆蓋／建塔孤兒清理），並讓 `run-balance.ts`（`--spire2 --school=<id>`、`-F7` Boss 判定）與 `heuristic-driver.ts`（熔解／營地 4 選 1／地貌爐心／中繼點升階）原生支援 Spire 2.0。

## 下一步唯一行動（Next Single Action）
- 合併 M15 後，依下方 **80 場 Spire 2.0 真實基準** 針對 `sculptor`（0%）與 `mirror`（25%）進行數值／AI 調校，並鎖定 Spire 2.0 新 `CONFIG_HASH`。

## 已知風險
- **Spire 2.0 四學派 A0 基準（各 N=20，3×7=21 層、每戰 2 輪五選一，0 崩潰／0 違規／0 軟鎖）**：`tinker` **`60%`**（avg 20.6F）、`resonance` **`50%`**（avg 20.5F）、`mirror` **`25%`**（avg 19.9F，Act 3 95%）、`sculptor` **`0%`**（avg 6.25F，Act 2 15%）。
- **Spire M5-B2 鎖定平衡（N=200，A0 建築師，`CONFIG_HASH 3e4b4752`）**：`test:balance:strict` **PASSED ✅**（勝率 **`50.0%`**、`monkey: 0%`、五色極差 **`9.76%`**［紅 `51.1%`／藍 `47.1%`／黃 `46.3%`／綠 `48.7%`／紫 `56.1%`］、最高遺物 `RL-15 69.12%`）。
- **4 領主 × `A0 / A5 / A10` 矩陣（各 N=20）**：`architect 75/50/20%`、`alchemist 55/55/30%`、`geometer 45/40/25%`、`gambler 70/45/50%`。
- Spire M2–M4（PR #5–#7）沒有經 Gate 2 Spec 即合併；後續可補寫事後 Spec。
- **Spire M5-E1 六邊形星盤（N=200，A0 建築師，`CONFIG_HASH 3e4b4752` 未變）**：`test:balance:strict` **PASSED ✅**（勝率 `52.5%`、`monkey: 0%`、五色極差 `7.17%`、`avgHpOnWin 14.85`）；L4 Bot 0 軟鎖／0 不變量違規。入口→出口距離 `2r`（Act 1 = 10），與舊矩形相當，故 E3 預期僅需確認。
- **Spire M5-E2 擴張系統（N=200，A0）**：`test:balance`（CI 門檻）PASSED（勝率 `53.5%`、monkey 0%、maxRelic `73.61%`）；但 `test:balance:strict` **FAILED**：五色極差 `15.96% > 12%`（黃 42.86% vs 紫 58.82%）——由 Bot 擴張選擇造成的色別偏差，留待 **E3** 調整，不放寬門檻。L4 Bot 0 崩潰／0 不變量違規／0 軟鎖。
- **Spire M5-E3 平衡確認（N=1000，A0）**：`test:balance:1000` STRICT PASSED ✅（勝率 `57.4%`、五色極差 `8.39%`、maxRelic `77.88%`）；上列 N=200 strict 色差為雜訊。
- **L5 未驗證**：六邊形改變畫面與座標，CI `visual` 黃金截圖可能失敗；基線更新須人類核准（不自行 `--update-snapshots`），主要 UI 調整留待 E4。
