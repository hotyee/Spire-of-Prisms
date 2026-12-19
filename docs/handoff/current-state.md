# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-19（目前分支 `feat/spire-m5d-ftue-bgm-polish`）
- **main 最新合併**：`01b21bc refactor(m5c): extract Spire slates, affixes, terrain cards & events to validated JSON (#14)`
- **CONFIG_HASH**：`3e4b4752`
- **L2 單元測試檔**：32 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#14 m5c、#13 m5b2、#12 m5b1、#11 m4.1、#10 m4、#3 deps-dev
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔），Track B。由 Hex Gem TD 引擎分叉，里程碑自 Spire M1 起重新計算（見 `milestone-tracker.md`）。
- **已合併**：Spire M1～M4.1（#5～#7、#10～#11）、文件同步（#8）、Spire M5-A（#9）、Spire M5-B1（#12）、Spire M5-B2（#13，`CONFIG_HASH 3e4b4752`）、Spire M5-C（#14，`spire.json` 資料驅動化）、Dependabot #1/#2/#3（vite 8）。
- **本 PR（Spire M5-D1，輕量 QA）**：分支 `feat/spire-m5d-ftue-bgm-polish`，Spec `docs/specs/spire-m5d-ftue-bgm-polish.md`。新增前 3 層漸進式非侵入新手引導卡（`src/ui/ftue-guide.ts`：選路／拉路徑／開戰／地貌手牌，可略過並於設定重開），以及設定「🎨 色盲符號輔助」（`colorblindMode`，五色幾何符號 ▲◆●■✦）。

## 下一步唯一行動（Next Single Action）
- 完成 M5-D1 PR 的 CI（含 L5 桌面與手機響應式測試）並合併後，立刻推進 **Spire M5-D2（Act 1–3 動態 BGM ＋ 星盤外環擴張演出）**。

## 已知風險
- **Spire M5-B2 鎖定平衡（N=200，A0 建築師，`CONFIG_HASH 3e4b4752`）**：`test:balance:strict` **PASSED ✅**（勝率 **`50.0%`**、`monkey: 0%`、五色極差 **`9.76%`**［紅 `51.1%`／藍 `47.1%`／黃 `46.3%`／綠 `48.7%`／紫 `56.1%`］、最高遺物 `RL-15 69.12%`）。
- **4 領主 × `A0 / A5 / A10` 矩陣（各 N=20）**：`architect 75/50/20%`、`alchemist 55/55/30%`、`geometer 45/40/25%`、`gambler 70/45/50%`。
- Spire M2–M4（PR #5–#7）沒有經 Gate 2 Spec 即合併；後續可補寫事後 Spec。
