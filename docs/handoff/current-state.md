# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-19（目前分支 `feat/spire-m5a-bot-and-sim`）
- **main 最新合併**：`5b60181 chore(deps): bump actions/upload-artifact (#1)`
- **CONFIG_HASH**：`90db0ebc`
- **L2 單元測試檔**：28 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#1 deps、#2 deps-dev、#8、#7 m4、#6 m3、#5 m2
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔），Track B。由 Hex Gem TD 引擎分叉，里程碑自 Spire M1 起重新計算（見 `milestone-tracker.md`）。
- **已合併**：Spire M1（底盤移植）、M2（路線圖 DAG＋擴張星盤，#5）、M3（地形卡／詞綴中繼點／8 石板，#6）、M4（未完成；10 星界事件＋黑市地貌卡，#7）、文件同步（#8）、Dependabot #1/#2。
- **本 PR（Spire M5-A，完整 QA）**：分支 `feat/spire-m5a-bot-and-sim`，Spec `docs/specs/spire-m5a-bot-and-sim.md`。將 L4 Bot（Fuzz + Heuristic）與 L3 平衡模擬預設切換至 Spire 模式（`--mode=legacy` 保留）、於 `src/core/invariants.ts` 補齊 Spire 邊界／中繼點／石板／DAG 狀態機不變量，並順手修復 2 個核心 Bug（黑市 `terraform` 商項被不變量誤拒、`chasm` 地貌卡未清既有石板與高度）。

## 下一步唯一行動（Next Single Action）
- 完成 M5-A PR 的 CI 綠燈與獨立 Gate 4 QA 審查並合併後，依序選擇：補齊 **M4 殘項（Seed 分享碼、歷史通關殿堂）** 或啟動 **M5-B（Spire 數值平衡調校，目前 A0 勝率 88.5% 偏高）**。

## 已知風險
- **Spire A0 平衡基線（M5-A 200 場報表，CONFIG_HASH `90db0ebc`）**：勝率 `88.5%`（177/200）、均餘血 `14.49`、Monkey 勝率 `0%`、Act 2 到達率 `99.5%`、Act 3 到達率 `99%`、紫塔 `100%`（42/42）、五色極差 `17.14%`、場均鋪設 `20.39` 張地貌卡／`9.8` 塊石板／`3.62` 個中繼點。玩家善用地貌與中繼點時整體偏簡單，須於 M5-B 調校。
- Spire M2–M4 皆**沒有經 Gate 2 Spec** 即合併，且無獨立 Gate 4 QA 紀錄；M5-B 內須補寫事後 Spec。
- Dependabot PR #3（vite 6→8）已留言 `@dependabot rebase`，待 CI 重跑後再評估；#4（TS 7）因 `typescript-eslint@8.75.0` peerDependency 衝突已關閉。
- `tests/unit` 仍含繼承的 `m3xx` 舊檔名測試，尚未核對與 Spire 機制的對應。
