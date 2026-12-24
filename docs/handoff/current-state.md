# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-24（目前分支 `feat/spatial-slates-pr2`）
- **main 最新合併**：`611bc55 feat(spire): 11 zero-damage spatial slates, decoupled terrain, and Plan B Sculptor (PR-1) (#145)`
- **CONFIG_HASH**：`9be4898d`
- **L2 單元測試檔**：70 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#145 spire、#143 spire、#142 spire、#141 combat、#139 spire、#138 render
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **專案**：Spire of Prisms（稜鏡尖塔・斷光紀），Track B。單一 Spire 2.0 運行態，6 大活躍流派：`tinker` / `ember_mortar`（紅）/ `volt_conductor`（黃）/ `prism_lens`（藍）/ `prism_weaver` / `sculptor`。
- **權威設計總表**：[`docs/design/spire-2-pillars.md`](../design/spire-2-pillars.md)；本批插單 Spec：[`docs/specs/spatial-slates-and-sculptor-b.md`](../specs/spatial-slates-and-sculptor-b.md)。
- **已合併 PR-1（`#145`，`main 611bc55`）**：11 張零直傷空間石板、拔除隨機地形卡與隱藏跨地形反應（保留經典 `!state.spire` `lava` DoT）、乾淨擴張、方案 B 刻紋師核心與位移防軟鎖。
- **本分支（`feat/spatial-slates-pr2`，待 Gate 4 輕量 QA）**：
  - **零修改 `src/core/**` 與 `src/data/**`**（`src/` `+261 / -62`）。
  - **UI 與雙渲染**：移除舊刻紋師無塔／免費牆／地貌爐心 UI，改為 `#btn-move-slate`（`PLACE_5` 與 `PREP`）、`#hud-sculptor-kit` 方案 B 徽章、選單卡片更新（免費移／2層選／塔傷 -12%）。
  - **`MOVE_SLATE` 免費搬移互動**：支援桌面點擊（`board-actions.ts`）、手機兩段式預覽確認（`touch-preview.ts`）、`PREP` 點擊空石板直接搬移，與 Canvas2D／PixiJS 雙渲染可搬移高亮及合法／非法目標預覽。
  - **空間石板辨識度**：手牌／選牌卡顯示 emoji 圖示與色框及「路徑／祭壇」標籤、塔檢視面板顯示腳下石板加成、`PLACE_5` 可顯示刻紋師選牌彈窗、祭壇石板於塔下保留外圈光環、`repulse`/`vortex` 脈衝就緒提示。

## 下一步唯一行動（Next Single Action）
- **審核並合併 PR-2（輕量 QA，CI L5 權威判定）**，隨後推進 **PR-3**：智慧空間 Bot 策略（轉角／距離／孤島／聚怪評分）與 6 流派 N=200/N=1,000 L3 平衡校準。

## 已知風險與基線
- **現行 `CONFIG_HASH`**：`9be4898d`（PR-2 未改核心／資料）。
- **PR-2 本地驗證摘要**：L1 `typecheck+lint+build` ✅（18.9s）／L2 `353/353` ✅（17.8s）；L5 本地 VM 僅裝 `chromium-1255`（缺 `1259`），由 GitHub Actions CI 執行 L5 權威裁判。
- **L5 黃金截圖**：CI 已啟用 `CHECK_VISUAL_SNAPSHOTS=1`，未經人類核准禁止 `--update-snapshots`。
- **中長期結構債**：`src/style.css`、`src/core/combat.ts`、`src/render/pixi-renderer.ts` 偏肥大。
- **歷史債**：Spire M2–M4（PR #5–#7）未經 Gate 2 Spec 即合併。
