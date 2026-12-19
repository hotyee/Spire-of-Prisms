# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-19（目前分支 `feat/spire-m6c-title-and-lore`）
- **main 最新合併**：`84089f8 feat(m6b): HUD declutter, monochrome brass SVG icons & matte slate chrome (#24)`
- **CONFIG_HASH**：`3e4b4752`
- **L2 單元測試檔**：38 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#24 m6b、#23 m6a、#22 spec、#21 m5e4、#20 m5e3、#19 m5e2
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔），Track B。由 Hex Gem TD 引擎分叉，里程碑自 Spire M1 起重新計算（見 `milestone-tracker.md`）。
- **已合併**：Spire M1～M4.1（#5～#7、#10～#11）、文件同步（#8）、Spire M5-A（#9）、Spire M5-B1（#12）、Spire M5-B2（#13，`CONFIG_HASH 3e4b4752`）、Spire M5-C（#14，`spire.json` 資料驅動化）、Spire M5-D1（#15，FTUE＋色盲符號輔助）、Dependabot #1/#2/#3（vite 8）。
- **本 PR（Spire M6-C，輕量 QA：UI／樣式／文案）**：分支 `feat/spire-m6c-title-and-lore`，Spec `docs/specs/spire-m6-astrolabe-art-and-lore.md`。標題畫面套用黃昏雲海氛圍、霧面胡桃石板卡片、單條細金線與襯線雕刻標題（`title-heading-serif`）；移除過時 `11×9 → 13×11 → 15×13` 描述與多餘 Emoji，改寫為《斷光紀》精簡世界觀（大稜鏡既碎、踏入折光塔、登塔學派、通關殿堂）；`src/ui/expansion-banner.ts` 新增 `getActLoreSubtitle(act)` 三章詩意短句（保留既有 `formatBoardExpansionBanner` 不變）；新增 `tests/unit/spire-m6c-title-and-lore.test.ts`。未動 `src/core/**`、`src/data/**`，`CONFIG_HASH 3e4b4752` 不變；**未更新任何 L5 黃金截圖基線**。

## 下一步唯一行動（Next Single Action）
- M6-C 合併後 **Spire M6（A/B/C）全部完成**；下一步由人類試玩驗收並決定後續（例如 M7 發行準備、實機微調或將概念圖主視覺進一步導入標題頁）。

## 已知風險
- **Spire M5-B2 鎖定平衡（N=200，A0 建築師，`CONFIG_HASH 3e4b4752`）**：`test:balance:strict` **PASSED ✅**（勝率 **`50.0%`**、`monkey: 0%`、五色極差 **`9.76%`**［紅 `51.1%`／藍 `47.1%`／黃 `46.3%`／綠 `48.7%`／紫 `56.1%`］、最高遺物 `RL-15 69.12%`）。
- **4 領主 × `A0 / A5 / A10` 矩陣（各 N=20）**：`architect 75/50/20%`、`alchemist 55/55/30%`、`geometer 45/40/25%`、`gambler 70/45/50%`。
- Spire M2–M4（PR #5–#7）沒有經 Gate 2 Spec 即合併；後續可補寫事後 Spec。
- **Spire M5-E1 六邊形星盤（N=200，A0 建築師，`CONFIG_HASH 3e4b4752` 未變）**：`test:balance:strict` **PASSED ✅**（勝率 `52.5%`、`monkey: 0%`、五色極差 `7.17%`、`avgHpOnWin 14.85`）；L4 Bot 0 軟鎖／0 不變量違規。入口→出口距離 `2r`（Act 1 = 10），與舊矩形相當，故 E3 預期僅需確認。
- **Spire M5-E2 擴張系統（N=200，A0）**：`test:balance`（CI 門檻）PASSED（勝率 `53.5%`、monkey 0%、maxRelic `73.61%`）；但 `test:balance:strict` **FAILED**：五色極差 `15.96% > 12%`（黃 42.86% vs 紫 58.82%）——由 Bot 擴張選擇造成的色別偏差，留待 **E3** 調整，不放寬門檻。L4 Bot 0 崩潰／0 不變量違規／0 軟鎖。
- **Spire M5-E3 平衡確認（N=1000，A0）**：`test:balance:1000` STRICT PASSED ✅（勝率 `57.4%`、五色極差 `8.39%`、maxRelic `77.88%`）；上列 N=200 strict 色差為雜訊。
- **L5 未驗證**：六邊形改變畫面與座標，CI `visual` 黃金截圖可能失敗；基線更新須人類核准（不自行 `--update-snapshots`），主要 UI 調整留待 E4。
