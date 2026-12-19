# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-19（目前分支 `feat/spire-m5c-data-driven-cleanup`）
- **main 最新合併**：`ac4250e feat(m5b2): calibrate Spire A0 curve, gem parity & strict lock (CONFIG_HASH 3e4b4752) (#13)`
- **CONFIG_HASH**：`3e4b4752`
- **L2 單元測試檔**：31 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#13 m5b2、#12 m5b1、#11 m4.1、#10 m4、#3 deps-dev、#9 m5a
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔），Track B。由 Hex Gem TD 引擎分叉，里程碑自 Spire M1 起重新計算（見 `milestone-tracker.md`）。
- **已合併**：Spire M1～M4.1（#5～#7、#10～#11）、文件同步（#8）、Spire M5-A（#9）、Spire M5-B1（#12）、Spire M5-B2（#13，`CONFIG_HASH 3e4b4752`）、Dependabot #1/#2/#3（vite 8）。
- **本 PR（Spire M5-C，完整 QA）**：分支 `feat/spire-m5c-data-driven-cleanup`，Spec `docs/specs/spire-m5c-data-driven-and-cleanup.md`。零行為變更重構：將 8 種石板、5 種中繼點詞綴、7 種地形雕塑卡與 10 個星界事件文案無損抽離至 `src/data/spire.json`＋`src/data/spire-schema.ts`（Zod 驗證），並同步更新 `docs/art/asset-manifest.yaml` 至 Spire / `3e4b4752`。

## 下一步唯一行動（Next Single Action）
- 完成 M5-C PR CI 與獨立 QA 合併後，啟動 **Spire M5-D（新手引導 FTUE、Act 1–3/Boss BGM、向量圖示、擴張演出與色盲輔助）** 或 **M6 i18n 多語系**，先寫 Gate 2 Spec。

## 已知風險
- **Spire M5-B2 鎖定平衡（N=200，A0 建築師，`CONFIG_HASH 3e4b4752`）**：`test:balance:strict` **PASSED ✅**（勝率 **`50.0%`**、`monkey: 0%`、五色極差 **`9.76%`**［紅 `51.1%`／藍 `47.1%`／黃 `46.3%`／綠 `48.7%`／紫 `56.1%`］、最高遺物 `RL-15 69.12%`）。
- **4 領主 × `A0 / A5 / A10` 矩陣（各 N=20）**：`architect 75/50/20%`、`alchemist 55/55/30%`、`geometer 45/40/25%`、`gambler 70/45/50%`。
- Spire M2–M4（PR #5–#7）沒有經 Gate 2 Spec 即合併；後續可補寫事後 Spec。
