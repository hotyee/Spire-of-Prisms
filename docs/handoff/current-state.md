# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-19（目前分支 `feat/spire-m4-seed-and-hof`）
- **main 最新合併**：`333f4f0 chore(deps-dev): bump vite from 6.4.6 to 8.4.4 (#3)`
- **CONFIG_HASH**：`90db0ebc`
- **L2 單元測試檔**：29 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#3 deps-dev、#9 m5a、#1 deps、#2 deps-dev、#8、#7 m4
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔），Track B。由 Hex Gem TD 引擎分叉，里程碑自 Spire M1 起重新計算（見 `milestone-tracker.md`）。
- **已合併**：Spire M1（底盤移植）、M2（路線圖 DAG＋擴張星盤，#5）、M3（地形卡／詞綴中繼點／8 石板，#6）、M4 前半（10 星界事件＋黑市地貌卡，#7）、文件同步（#8）、Spire M5-A（Spire L4 Bot／L3 遙測與核心不變量，#9）、Dependabot #1/#2/#3（vite 8）。
- **本 PR（Spire M4 收尾，完整 QA）**：分支 `feat/spire-m4-seed-and-hof`，Spec `docs/specs/spire-m4-seed-and-hall-of-fame.md`。新增結構化 Seed 分享碼（`src/core/seed-code.ts`，`SOP-A<n>-<LORD>-<B36>`＋`?seed=` 連結預填）、獨立儲存槽 `hall_of_fame`（上限 30 筆＋優先保留高 Ascension 通關紀錄）、主選單「🏆 歷史通關殿堂」Modal（篩選／複製碼／一鍵復盤）與結算畫面複製分享碼／連結按鈕。

## 下一步唯一行動（Next Single Action）
- 完成 M4 收尾 PR 的 CI 綠燈與獨立 Gate 4 QA 審查並合併（正式將 M4 關單）後，啟動 **Spire M5-B（Spire 數值平衡調校與視覺打磨）**，先寫 Gate 2 Spec。

## 已知風險
- **Spire A0 平衡基線（M5-A 200 場報表，CONFIG_HASH `90db0ebc`）**：勝率 `88.5%`（177/200）、均餘血 `14.49`、Monkey 勝率 `0%`、Act 2 到達率 `99.5%`、Act 3 到達率 `99%`、紫塔 `100%`（42/42）、五色極差 `17.14%`、場均鋪設 `20.39` 張地貌卡／`9.8` 塊石板／`3.62` 個中繼點。玩家善用地貌與中繼點時整體偏簡單，須於 M5-B 調校。
- Spire M2–M4（PR #5–#7）沒有經 Gate 2 Spec 即合併；M5-B 內須補寫事後 Spec。
- `tests/unit` 仍含繼承的 `m3xx` 舊檔名測試，尚未核對與 Spire 機制的對應。
