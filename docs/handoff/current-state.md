# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-19（目前分支 `feat/spire-m5b2-balance-lock`）
- **main 最新合併**：`b0230d2 feat(m5b1): checkpoint cap 3 with overflow reward & pro-level Heuristic Bot (#12)`
- **CONFIG_HASH**：`3e4b4752`
- **L2 單元測試檔**：30 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#12 m5b1、#11 m4.1、#10 m4、#3 deps-dev、#9 m5a、#1 deps
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔），Track B。由 Hex Gem TD 引擎分叉，里程碑自 Spire M1 起重新計算（見 `milestone-tracker.md`）。
- **已合併**：Spire M1～M4.1（#5～#7、#10～#11）、文件同步（#8）、Spire M5-A（#9）、Spire M5-B1（#12）、Dependabot #1/#2/#3（vite 8）。
- **本 PR（Spire M5-B2，完整 QA）**：分支 `feat/spire-m5b2-balance-lock`，Spec `docs/specs/spire-m5b-balance-and-pacing.md`。調降普通戰地貌／石板掉落率（`50% → 25%`）、重調 Act 1–3 曲線（`baseHp: 92, exp: 1.235, elite: 1.58, boss: 15/18/22`）與五色寶石（`gems.json`，紫塔降至 `0.8 spd` 並微調紅／綠／藍），恢復 Spire A0 `--strict` 門檻並鎖定 **`CONFIG_HASH 3e4b4752`**。

## 下一步唯一行動（Next Single Action）
- 完成 M5-B2 PR CI 與獨立 QA 合併後，規劃 **M5-C（資料驅動化：搬移事件／石板／中繼點詞綴進 JSON＋清理舊地圖）** 或 **M5-D（新手引導、BGM、向量圖示與擴張演出）**。

## 已知風險
- **Spire M5-B2 鎖定平衡（N=200，A0 建築師，`CONFIG_HASH 3e4b4752`）**：`test:balance:strict` **PASSED ✅**（勝率 **`50.0%`**、`monkey: 0%`、五色極差 **`9.76%`**［紅 `51.1%`／藍 `47.1%`／黃 `46.3%`／綠 `48.7%`／紫 `56.1%`］、最高遺物 `RL-15 69.12%`、非 Boss 死亡分布均勻 `≤ 4%`、場均地貌卡 `15.2`／石板 `8.43`／中繼點 `2.67`）。
- **4 領主 × `A0 / A5 / A10` 矩陣（各 N=20）**：`architect 75/50/20%`、`alchemist 55/55/30%`、`geometer 45/40/25%`、`gambler 70/45/50%`（難度梯度正常）。
- Spire M2–M4（PR #5–#7）沒有經 Gate 2 Spec 即合併；後續可於 M5-C 補寫事後 Spec。
