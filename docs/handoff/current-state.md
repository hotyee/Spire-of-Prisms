# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-19（目前分支 `feat/spire-m5e2-expansion-system`）
- **main 最新合併**：`537a6b0 feat(m5e1): hexagonal Spire board (r=5), top-left entry / bottom-right exit gates, 21x21 grid, save v2 (#18)`
- **CONFIG_HASH**：`3e4b4752`
- **L2 單元測試檔**：35 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#18 m5e1、#17 spec、#16 m5d2、#15 m5d1、#14 m5c、#13 m5b2
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔），Track B。由 Hex Gem TD 引擎分叉，里程碑自 Spire M1 起重新計算（見 `milestone-tracker.md`）。
- **已合併**：Spire M1～M4.1（#5～#7、#10～#11）、文件同步（#8）、Spire M5-A（#9）、Spire M5-B1（#12）、Spire M5-B2（#13，`CONFIG_HASH 3e4b4752`）、Spire M5-C（#14，`spire.json` 資料驅動化）、Spire M5-D1（#15，FTUE＋色盲符號輔助）、Dependabot #1/#2/#3（vite 8）。
- **本 PR（Spire M5-E2，完整 QA）**：分支 `feat/spire-m5e2-expansion-system`，Spec `docs/specs/spire-m5e-expansion-choice.md`。`src/data/spire.json` 新增 9 種擴張形狀（`expansionShapes`，Zod 驗證；規則 ring／wing×6／long_axis／waist，標籤 path／space／uniform）；`GameState.spire` 新增 `shapeCells`／`pendingExpansion`／`expansionHistory`／`bonusDraws`；新指令 `CHOOSE_SPIRE_EXPANSION`；Act 1/2 Boss 通關後以 `drawSpireExpansionOptions(seed, act, shape)` 決定性抽 3 種（≥1 路徑型＋≥1 空間型），選前阻擋選路，選定後新格 void→empty、大門重算、下一場戰鬥多一輪五選一；空間型形狀保證不移動大門；不變量（形狀連通、含初始六邊形、history／bonusDraws／pending 合法）；Bot／Fuzz 支援；暫以文字卡片抉擇（E4 換成形狀預覽）；`SAVE_FORMAT_VERSION 3`；`CONFIG_HASH` 仍 `3e4b4752`（spire.json 不在雜湊範圍）。**注意**：Spec 寫「全周環約 +66 格」實為 +36 格（r=5→6，6r），其餘形狀 ~+25–45 格。

## 下一步唯一行動（Next Single Action）
- M5-E2 合併後推進 **M5-E3（L3 重新平衡＋`CONFIG_HASH` 重鎖）**，再 **M5-E4（形狀預覽 Modal、六邊形渲染、大門標記、Playwright）**；人類需核准 L5 黃金截圖基線更新。

## 已知風險
- **Spire M5-B2 鎖定平衡（N=200，A0 建築師，`CONFIG_HASH 3e4b4752`）**：`test:balance:strict` **PASSED ✅**（勝率 **`50.0%`**、`monkey: 0%`、五色極差 **`9.76%`**［紅 `51.1%`／藍 `47.1%`／黃 `46.3%`／綠 `48.7%`／紫 `56.1%`］、最高遺物 `RL-15 69.12%`）。
- **4 領主 × `A0 / A5 / A10` 矩陣（各 N=20）**：`architect 75/50/20%`、`alchemist 55/55/30%`、`geometer 45/40/25%`、`gambler 70/45/50%`。
- Spire M2–M4（PR #5–#7）沒有經 Gate 2 Spec 即合併；後續可補寫事後 Spec。
- **Spire M5-E1 六邊形星盤（N=200，A0 建築師，`CONFIG_HASH 3e4b4752` 未變）**：`test:balance:strict` **PASSED ✅**（勝率 `52.5%`、`monkey: 0%`、五色極差 `7.17%`、`avgHpOnWin 14.85`）；L4 Bot 0 軟鎖／0 不變量違規。入口→出口距離 `2r`（Act 1 = 10），與舊矩形相當，故 E3 預期僅需確認。
- **Spire M5-E2 擴張系統（N=200，A0）**：`test:balance`（CI 門檻）PASSED（勝率 `53.5%`、monkey 0%、maxRelic `73.61%`）；但 `test:balance:strict` **FAILED**：五色極差 `15.96% > 12%`（黃 42.86% vs 紫 58.82%）——由 Bot 擴張選擇造成的色別偏差，留待 **E3** 調整，不放寬門檻。L4 Bot 0 崩潰／0 不變量違規／0 軟鎖。
- **L5 未驗證**：六邊形改變畫面與座標，CI `visual` 黃金截圖可能失敗；基線更新須人類核准（不自行 `--update-snapshots`），主要 UI 調整留待 E4。
