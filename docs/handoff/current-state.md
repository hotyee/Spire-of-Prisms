# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-20（目前分支 `feat/spire2-m14-complete-audit`）
- **main 最新合併**：`45356f9 fix(spire2): fix post-Boss relic UI freeze & improve 5-floor build pacing (#48)`
- **CONFIG_HASH**：`3e4b4752`
- **L2 單元測試檔**：55 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#48 spire2、#47 spire2、#46 spire2、#45 spire2、#44 spire2-m10b、#43 spire2-m10a
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔），Track B。由 Hex Gem TD 引擎分叉，里程碑自 Spire M1 起重新計算（見 `milestone-tracker.md`）。
- **已合併**：Spire M1～M7（#5～#35）、Spire 2.0 M8～M13＋試玩修復（#36～#48，`main` `45356f9`：每章 7 關 × 3 章 = 21 層、每場戰鬥 2 輪五選一、修復打完 Boss 三選一遺物卡死）。
- **本 PR（Spire 2.0 M14，完整 QA）**：分支 `feat/spire2-m14-complete-audit`。全面修正舊 `/27 層` 與 8 階抽池顯示（對齊 4 階精簡池與 21 層），並補齊剩餘 7 項遺物被動（`S2R-C01` / `C02` / `C07` / `M04` / `R04` / `S02` / `T03`）。

## 下一步唯一行動（Next Single Action）
- 合併 M14 後進行人類 21 層實機試玩；後續依手感啟動 **Spire 2.0 四學派 L3 平衡調校與新 `CONFIG_HASH` 鎖定**。

## 已知風險
- **Spire M5-B2 鎖定平衡（N=200，A0 建築師，`CONFIG_HASH 3e4b4752`）**：`test:balance:strict` **PASSED ✅**（勝率 **`50.0%`**、`monkey: 0%`、五色極差 **`9.76%`**［紅 `51.1%`／藍 `47.1%`／黃 `46.3%`／綠 `48.7%`／紫 `56.1%`］、最高遺物 `RL-15 69.12%`）。
- **4 領主 × `A0 / A5 / A10` 矩陣（各 N=20）**：`architect 75/50/20%`、`alchemist 55/55/30%`、`geometer 45/40/25%`、`gambler 70/45/50%`。
- Spire M2–M4（PR #5–#7）沒有經 Gate 2 Spec 即合併；後續可補寫事後 Spec。
- **Spire M5-E1 六邊形星盤（N=200，A0 建築師，`CONFIG_HASH 3e4b4752` 未變）**：`test:balance:strict` **PASSED ✅**（勝率 `52.5%`、`monkey: 0%`、五色極差 `7.17%`、`avgHpOnWin 14.85`）；L4 Bot 0 軟鎖／0 不變量違規。入口→出口距離 `2r`（Act 1 = 10），與舊矩形相當，故 E3 預期僅需確認。
- **Spire M5-E2 擴張系統（N=200，A0）**：`test:balance`（CI 門檻）PASSED（勝率 `53.5%`、monkey 0%、maxRelic `73.61%`）；但 `test:balance:strict` **FAILED**：五色極差 `15.96% > 12%`（黃 42.86% vs 紫 58.82%）——由 Bot 擴張選擇造成的色別偏差，留待 **E3** 調整，不放寬門檻。L4 Bot 0 崩潰／0 不變量違規／0 軟鎖。
- **Spire M5-E3 平衡確認（N=1000，A0）**：`test:balance:1000` STRICT PASSED ✅（勝率 `57.4%`、五色極差 `8.39%`、maxRelic `77.88%`）；上列 N=200 strict 色差為雜訊。
- **L5 未驗證**：六邊形改變畫面與座標，CI `visual` 黃金截圖可能失敗；基線更新須人類核准（不自行 `--update-snapshots`），主要 UI 調整留待 E4。
