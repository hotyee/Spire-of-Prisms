# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-19（目前分支 `feat/spire-m41-title-cleanup`）
- **main 最新合併**：`3db636e feat(m4): structured Seed Share Codes and Hall of Fame persistence & UI (#10)`
- **CONFIG_HASH**：`90db0ebc`
- **L2 單元測試檔**：29 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#10 m4、#3 deps-dev、#9 m5a、#1 deps、#2 deps-dev、#8
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔），Track B。由 Hex Gem TD 引擎分叉，里程碑自 Spire M1 起重新計算（見 `milestone-tracker.md`）。
- **已合併**：Spire M1～M4（#5～#7、#10）、文件同步（#8）、Spire M5-A（#9）、Dependabot #1/#2/#3（vite 8）。
- **本 PR（Spire M4.1 插單，輕量 QA）**：分支 `feat/spire-m41-title-cleanup`，Spec `docs/specs/spire-m4-1-title-cleanup.md`。移除網頁主選單殘留的舊版第一章／第二章 12 關卡與「經典關卡模式／全部關卡開放」，改為 Spire 專屬的 **4 位領主選擇**＋**Ascension 0–10 難度選擇**（開局 100% 開放），修正續玩按鈕的 Spire 進度顯示，並同步更新 Playwright E2E。

## 下一步唯一行動（Next Single Action）
- 完成 M4.1 PR 的 CI（含 L5 桌面與手機響應式測試）並合併後，啟動 **Spire M5-B（Spire 數值平衡調校與視覺打磨）**，先寫 Gate 2 Spec。

## 已知風險
- **Spire A0 平衡基線（M5-A 200 場報表，CONFIG_HASH `90db0ebc`）**：勝率 `88.5%`（177/200）、均餘血 `14.49`、Monkey 勝率 `0%`、Act 2 到達率 `99.5%`、Act 3 到達率 `99%`、紫塔 `100%`（42/42）、五色極差 `17.14%`、場均鋪設 `20.39` 張地貌卡／`9.8` 塊石板／`3.62` 個中繼點。玩家善用地貌與中繼點時整體偏簡單，須於 M5-B 調校。
- Spire M2–M4（PR #5–#7）沒有經 Gate 2 Spec 即合併；M5-B 內須補寫事後 Spec。
- `tests/unit` 仍含繼承的 `m3xx` 舊檔名測試，尚未核對與 Spire 機制的對應。
