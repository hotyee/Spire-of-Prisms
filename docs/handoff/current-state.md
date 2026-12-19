# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-19（目前分支 `feat/spire-m5d2-bgm-and-expansion-fx`）
- **main 最新合併**：`b264653 feat(m5d1): 前 3 層漸進式新手引導（FTUE）與色盲幾何符號輔助 (#15)`
- **CONFIG_HASH**：`3e4b4752`
- **L2 單元測試檔**：33 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#15 m5d1、#14 m5c、#13 m5b2、#12 m5b1、#11 m4.1、#10 m4
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔），Track B。由 Hex Gem TD 引擎分叉，里程碑自 Spire M1 起重新計算（見 `milestone-tracker.md`）。
- **已合併**：Spire M1～M4.1（#5～#7、#10～#11）、文件同步（#8）、Spire M5-A（#9）、Spire M5-B1（#12）、Spire M5-B2（#13，`CONFIG_HASH 3e4b4752`）、Spire M5-C（#14，`spire.json` 資料驅動化）、Spire M5-D1（#15，FTUE＋色盲符號輔助）、Dependabot #1/#2/#3（vite 8）。
- **本 PR（Spire M5-D2，輕量 QA）**：分支 `feat/spire-m5d2-bgm-and-expansion-fx`，Spec `docs/specs/spire-m5d-ftue-bgm-polish.md`。新增 `SoundEngine.setBgmAct(1|2|3)` 章節移調（Act 1: `0`、Act 2: `+2`、Act 3: `-2` 半音＋低通明暗微調）與 Act 1→2→3 星盤外環解封 2.5 秒星輝橫幅演出（`src/ui/expansion-banner.ts`＋`awakening` 音效），不動 `src/core/**`、`src/data/**` 與 `CONFIG_HASH`。

## 下一步唯一行動（Next Single Action）
- 完成 M5-D2 PR 的 CI（含 L5 桌面與手機響應式測試）並合併後，Spire M5 商業打磨收尾，進入 **Gate 5 實機試玩驗收／M6+（多語系／發行準備）規劃**。

## 已知風險
- **Spire M5-B2 鎖定平衡（N=200，A0 建築師，`CONFIG_HASH 3e4b4752`）**：`test:balance:strict` **PASSED ✅**（勝率 **`50.0%`**、`monkey: 0%`、五色極差 **`9.76%`**［紅 `51.1%`／藍 `47.1%`／黃 `46.3%`／綠 `48.7%`／紫 `56.1%`］、最高遺物 `RL-15 69.12%`）。
- **4 領主 × `A0 / A5 / A10` 矩陣（各 N=20）**：`architect 75/50/20%`、`alchemist 55/55/30%`、`geometer 45/40/25%`、`gambler 70/45/50%`。
- Spire M2–M4（PR #5–#7）沒有經 Gate 2 Spec 即合併；後續可補寫事後 Spec。
