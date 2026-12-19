# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-19（目前分支 `feat/spire-m5b1-bot-and-cp-cap`）
- **main 最新合併**：`87fa42e feat(m4.1): 移除舊版第一章／第二章 12 關卡 UI，換上 Spire 4 領主與 Ascension 0–10 選擇 (#11)`
- **CONFIG_HASH**：`90db0ebc`
- **L2 單元測試檔**：30 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#11 m4.1、#10 m4、#3 deps-dev、#9 m5a、#1 deps、#2 deps-dev
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔），Track B。由 Hex Gem TD 引擎分叉，里程碑自 Spire M1 起重新計算（見 `milestone-tracker.md`）。
- **已合併**：Spire M1～M4.1（#5～#7、#10～#11）、文件同步（#8）、Spire M5-A（#9）、Dependabot #1/#2/#3（vite 8）。
- **本 PR（Spire M5-B1，完整 QA）**：分支 `feat/spire-m5b1-bot-and-cp-cap`，Spec `docs/specs/spire-m5b-balance-and-pacing.md`。新增中繼點上限 `MAX_SPIRE_CHECKPOINTS = 3`（滿 3 個後溢出獎勵自動轉為「隨機祭壇石板＋+45G」，並補齊不變量與單元測試），並將 Heuristic Bot 升級為熟練玩家級（覺醒／專精深化／開第 4 槽／鎖珠重骰／目標模式最佳化）。

## 下一步唯一行動（Next Single Action）
- 完成 M5-B1 PR CI 與獨立 QA 合併後，立刻進入 **M5-B2（數值平衡校準 ＋ `--strict` 門檻）**：依下方熟練 Bot 200 場基線調校 Act 1–3 曲線、普通戰地貌掉落率與紫塔強度，並鎖定新 `CONFIG_HASH`。

## 已知風險
- **Spire M5-B1 熟練 Bot 200 場基線（A0，`CONFIG_HASH 90db0ebc`）**：勝率 **`93.5%`**（187/200）、Act 2 `99.5%`、Act 3 `99%`、五色極差 `11.43%`（紫塔 `100%`、藍塔 `88.57%`）、非 Boss 死亡 `0` 場（`A1-F9: 1, A2-F9: 1, A3-F9: 11`）；場均覺醒 `4.19`、專精 `5.42`、開槽 `2.52`、鎖珠 `1.17`、地貌卡 `18.83`、石板 `9.77`、中繼點 `2.72`。明顯偏簡單，將在 M5-B2 一次校準到位。
- Spire M2–M4（PR #5–#7）沒有經 Gate 2 Spec 即合併；後續可於 M5-C 補寫事後 Spec。
- `tests/unit` 仍含繼承的 `m3xx` 舊檔名測試，尚未核對與 Spire 機制的對應。
