# 插單規格：M3.9《2.5D 斜俯視立體化（Oblique 2.5D Perspective）》

- **狀態**：Gate 2 已核准（2026-12-15）
- **QA 風險分級**：**輕量 QA**（純渲染層與設定 UI；零異動 `src/core/**`、`src/data/**`、存檔格式破壞性變更或遊戲數值，`CONFIG_HASH 88a9ace4` 維持不變）
- **設計背景**：讓棋盤從純 90° 平面升級為約 50° 斜俯視 2.5D 浮島質感，同時原生內建 `elevation`（高度層）渲染架構，直接銜接下一階段 **M3.10《高台自然屏障與高地戰術（方案 B）》**。

## 1. 目標與非目標
- **目標**：
  1. 正交斜俯視投影（`yScale = 0.76`），維持 13×13 迷宮點擊 100% 精準與 60° 藍塔射線零畸變。
  2. 多層次立體繪製：深淵內凹（`-1`）、浮島地磚雙斜角側壁（`0`）、立體石牆峽谷（`+0.55`）、寶石塔基座＋階數懸浮晶體＋接觸陰影（`+0.75~+1.15`）、飛行／幽靈怪空中高度差（`+1.35`）與 Y-Sort 深度遮擋。
  3. 提供 **2.5D 立體／2D 平面** 一鍵切換（設定面板＋快捷鍵 `V`，`UserSettings.viewMode` 持久化）。
- **非目標**：
  - 不改用 Three.js 或真透視梯形投影。
  - M3.9 不動 `src/core/**` 與 `src/data/**`（高台 `plateau` 規則留待 M3.10 另立 Gate 2 規格與 L3 平衡驗證）。

## 2. 子 PR 切分（每 PR 正式碼異動 ≤ 600 行）
1. **M3.9-A（`feat/m39a-25d-projection`）**：建立 `src/render/projection.ts`（斜俯視幾何、尖頂六角雙正面側壁／深淵內壁頂點計算與 `elevationOffsetPx`）、擴充 `BoardTransform.yScale` 與 `GameRenderer.setViewMode`、新增 `UserSettings.viewMode`（A 階段預設 `'2d'` 維持現有黃金截圖全綠）、設定開關與快捷鍵 `V`、補齊投影往復單元測試。
2. **M3.9-B（`feat/m39b-pixi-25d-renderer`）**：PixiJS v8 主渲染器實作完整 2.5D 立體地磚、石牆柱體、深淵內壁、寶石塔懸浮＋接觸陰影、地空怪物高度差與 Y-Sort；將預設 `viewMode` 切為 `'2.5d'`，並於人類核准實機截圖後更新 L5 黃金基線。
3. **M3.9-C（`feat/m39c-canvas2d-and-e2e`）**：Canvas2D fallback 2.5D 對齊 ＋ 棋盤浮動 2.5D/2D 切換鈕與 E2E 測試。

## 3. 驗收標準
- `screenToHex(hexToScreen(h, tr), tr)` 在 `'2d'` 與 `'2.5d'`（含縮放／平移）對所有 13×13 格子皆 100% 精準往復。
- `CONFIG_HASH` 維持 `88a9ace4`，L1、L2、L5 全綠。
