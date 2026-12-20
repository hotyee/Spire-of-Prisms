# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-20（目前分支 `feat/spire-2-0-m13-wire-relics`）
- **main 最新合併**：`5e7c7c2 feat(spire2): wire M11 relics, events, campfire, reactions, fusion & 15-floor graph (#45)`
- **CONFIG_HASH**：`3e4b4752`
- **L2 單元測試檔**：53 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#45 spire2、#44 spire2-m10b、#43 spire2-m10a、#42 spire2-m9c、#41 spire2-m9b、#40 spire2-m9a
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔），Track B。由 Hex Gem TD 引擎分叉，里程碑自 Spire M1 起重新計算（見 `milestone-tracker.md`）。
- **已合併**：Spire M1～M7（#5～#35）、Spire 2.0 M8～M11（#36～#45，`main` `5e7c7c2`）。
- **本 PR（Spire 2.0 M12，完整 QA）**：分支 `feat/spire-2-0-m12-polish`。完成黑市 3 項新服務 UI（複製／強化／移除退款）、中繼點升階（`★→★+→★★` 35G）、雙態石板（刻紋師排除純塔石板）、4 學派 Bot 壓測（0 軟鎖／0 崩潰）並修復 `poolLevel` 上限與商店 Spire 2.0 遺物不變量。

## 下一步唯一行動（Next Single Action）
- 合併 M12 後可進行人類實機試玩；已知 **Spire 2.0（15 HP / 5 層）舊啟發式 Bot 4 學派勝率偏低（0/12）**，建議後續依試玩手感決定是否調整 Spire 2.0 數值曲線。

## 已知風險
- **Spire M5-B2 鎖定平衡（N=200，A0 建築師，`CONFIG_HASH 3e4b4752`）**：`test:balance:strict` **PASSED ✅**（勝率 **`50.0%`**、`monkey: 0%`、五色極差 **`9.76%`**［紅 `51.1%`／藍 `47.1%`／黃 `46.3%`／綠 `48.7%`／紫 `56.1%`］、最高遺物 `RL-15 69.12%`）。
- **4 領主 × `A0 / A5 / A10` 矩陣（各 N=20）**：`architect 75/50/20%`、`alchemist 55/55/30%`、`geometer 45/40/25%`、`gambler 70/45/50%`。
- Spire M2–M4（PR #5–#7）沒有經 Gate 2 Spec 即合併；後續可補寫事後 Spec。
- **Spire M5-E1 六邊形星盤（N=200，A0 建築師，`CONFIG_HASH 3e4b4752` 未變）**：`test:balance:strict` **PASSED ✅**（勝率 `52.5%`、`monkey: 0%`、五色極差 `7.17%`、`avgHpOnWin 14.85`）；L4 Bot 0 軟鎖／0 不變量違規。入口→出口距離 `2r`（Act 1 = 10），與舊矩形相當，故 E3 預期僅需確認。
- **Spire M5-E2 擴張系統（N=200，A0）**：`test:balance`（CI 門檻）PASSED（勝率 `53.5%`、monkey 0%、maxRelic `73.61%`）；但 `test:balance:strict` **FAILED**：五色極差 `15.96% > 12%`（黃 42.86% vs 紫 58.82%）——由 Bot 擴張選擇造成的色別偏差，留待 **E3** 調整，不放寬門檻。L4 Bot 0 崩潰／0 不變量違規／0 軟鎖。
- **Spire M5-E3 平衡確認（N=1000，A0）**：`test:balance:1000` STRICT PASSED ✅（勝率 `57.4%`、五色極差 `8.39%`、maxRelic `77.88%`）；上列 N=200 strict 色差為雜訊。
- **L5 未驗證**：六邊形改變畫面與座標，CI `visual` 黃金截圖可能失敗；基線更新須人類核准（不自行 `--update-snapshots`），主要 UI 調整留待 E4。
