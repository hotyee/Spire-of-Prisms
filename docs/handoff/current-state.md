# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-19（目前分支 `feat/spire-m63-intro-cinematic`）
- **main 最新合併**：`c9fccb1 feat(m6.2): carved matte slate hex textures, rift/core motifs & amber path glow (#27)`
- **CONFIG_HASH**：`3e4b4752`
- **L2 單元測試檔**：39 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#27 m6.2、#26 m6.1、#25 m6c、#24 m6b、#23 m6a、#22 spec
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔），Track B。由 Hex Gem TD 引擎分叉，里程碑自 Spire M1 起重新計算（見 `milestone-tracker.md`）。
- **已合併**：Spire M1～M4.1（#5～#7、#10～#11）、文件同步（#8）、Spire M5-A（#9）、Spire M5-B1（#12）、Spire M5-B2（#13，`CONFIG_HASH 3e4b4752`）、Spire M5-C（#14，`spire.json` 資料驅動化）、Spire M5-D1（#15，FTUE＋色盲符號輔助）、Dependabot #1/#2/#3（vite 8）。
- **本 PR（Spire M6.3，輕量 QA：UI／動畫／樣式）**：分支 `feat/spire-m63-intro-cinematic`。新增 `src/ui/intro-cinematic.ts`，重用第二張概念圖 `src/assets/title-keyart.webp` 製作約 4.6 秒的開場過場（慢速 Ken Burns 推鏡、雙層旋轉黃銅星象環、五道稜鏡折射光束、襯線標題《稜鏡尖塔・斷光紀》浮現、平滑淡入標題頁）。支援點擊／觸控／任意鍵即時略過，每個瀏覽器工作階段僅播一次；`?testMode=1` 與 `prefers-reduced-motion` 自動跳過。新增 `tests/unit/spire-m63-intro-cinematic.test.ts`。未動 `src/core/**`、`src/data/**`，`CONFIG_HASH 3e4b4752` 不變；**未更新任何 L5 黃金截圖基線**。

## 下一步唯一行動（Next Single Action）
- M6.3 合併後請人類開無痕視窗（或清除 `sessionStorage`）實機體驗開場動畫；後續可決定是否推進 M7 發行準備。

## 已知風險
- **Spire M5-B2 鎖定平衡（N=200，A0 建築師，`CONFIG_HASH 3e4b4752`）**：`test:balance:strict` **PASSED ✅**（勝率 **`50.0%`**、`monkey: 0%`、五色極差 **`9.76%`**［紅 `51.1%`／藍 `47.1%`／黃 `46.3%`／綠 `48.7%`／紫 `56.1%`］、最高遺物 `RL-15 69.12%`）。
- **4 領主 × `A0 / A5 / A10` 矩陣（各 N=20）**：`architect 75/50/20%`、`alchemist 55/55/30%`、`geometer 45/40/25%`、`gambler 70/45/50%`。
- Spire M2–M4（PR #5–#7）沒有經 Gate 2 Spec 即合併；後續可補寫事後 Spec。
- **Spire M5-E1 六邊形星盤（N=200，A0 建築師，`CONFIG_HASH 3e4b4752` 未變）**：`test:balance:strict` **PASSED ✅**（勝率 `52.5%`、`monkey: 0%`、五色極差 `7.17%`、`avgHpOnWin 14.85`）；L4 Bot 0 軟鎖／0 不變量違規。入口→出口距離 `2r`（Act 1 = 10），與舊矩形相當，故 E3 預期僅需確認。
- **Spire M5-E2 擴張系統（N=200，A0）**：`test:balance`（CI 門檻）PASSED（勝率 `53.5%`、monkey 0%、maxRelic `73.61%`）；但 `test:balance:strict` **FAILED**：五色極差 `15.96% > 12%`（黃 42.86% vs 紫 58.82%）——由 Bot 擴張選擇造成的色別偏差，留待 **E3** 調整，不放寬門檻。L4 Bot 0 崩潰／0 不變量違規／0 軟鎖。
- **Spire M5-E3 平衡確認（N=1000，A0）**：`test:balance:1000` STRICT PASSED ✅（勝率 `57.4%`、五色極差 `8.39%`、maxRelic `77.88%`）；上列 N=200 strict 色差為雜訊。
- **L5 未驗證**：六邊形改變畫面與座標，CI `visual` 黃金截圖可能失敗；基線更新須人類核准（不自行 `--update-snapshots`），主要 UI 調整留待 E4。
