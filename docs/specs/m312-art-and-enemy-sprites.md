# 插單輕量 Spec：`M3.12 — 美術與敵人精裝升級（路線 B+）`

- **狀態**：已核准（2026-12-16，人類核准）
- **插入位置**：在 `M3.11` 之後、`M4 Beta` 之前；延後原定 M4：是（輕量視覺精裝）
- **QA 風險分級**：輕量（僅觸及 `src/render/**`、`src/assets/**`、`tests/visual/**`；**不觸及** `src/core/**`、`src/data/**`、`src/platform/**`）

## 1. 為什麼現在做
2.5D 棋盤、立體晶體塔與高台已具備立體感，但敵人仍以程式幾何圖形繪製，精緻度與辨識度落後於場景。透過 AI 精繪統一「深空星象稜鏡」畫風的 2.5D 斜俯視去背敵人立繪，搭配呼吸／傾斜動態與星塵氛圍，可大幅拉齊整體商業視覺水準。

## 2. 範圍
- **範圍內**：
  1. 11 種敵人 2.5D 斜俯視去背立繪（`GRUNT`、`SWARM`、`CHARGER`、`JUGGER`、`PHASER`、`SPLITTER`、`SPLITTER_MINI`、`HERALD`、`BOSS_STONEHIDE`、`BOSS_PHASEWEAVER`、`BOSS_PRISMDEVOURER`）。
  2. 單張輕量去背圖集 `src/assets/enemies-atlas.webp`＋UV 定義 `src/render/enemy-sprites.ts`，PixiJS v8 與 Canvas2D 共用，載入前保留向量 fallback。
  3. 呼吸縮放、移動方向微傾與左右翻轉、受擊白閃、冰凍／中毒／破甲染色、地面接觸陰影與 Boss 光環。
  4. 棋盤深空星塵微粒氛圍（`testMode` 依 `simTime` 確定性演算）與邊緣光暈層次。
- **範圍外（明確不做）**：
  - 不改動任何 `src/core/**`、`src/data/**`、`src/platform/**` 數值、規則或存檔結構。
  - 不製作多幀逐格骨骼動畫。

## 3. 規則與數值
- 無核心規則與 `src/data/*.json` 變更；`CONFIG_HASH` 維持 `f7720505` 不變。

## 4. 驗收條件
- [ ] （L1）`npm run verify:l1` 通過，`dist/index.html` 維持單檔可執行且體積 ≤ 1.3 MB。
- [ ] （L2）既有 17 支 / 100 項單元測試全過，`CONFIG_HASH` 維持 `f7720505`。
- [ ] （L5）Playwright 雙解析度（PC 1280×720 ＋ Steam Deck 1280×800）通過且 0 runtime error；黃金截圖經人類目視預覽核准後更新。
- [ ] （Gate 5）人類檢視 M3.12-A 11 隻敵人全圖鑑預覽與 M3.12-B 實機戰鬥對比圖並核准。

## 5. 切片規劃
- **M3.12-A**：生成 11 種敵人精繪立繪 → 去背打包 `enemies-atlas.webp` → 產出全圖鑑預覽報告供人類驗收。
- **M3.12-B**：PixiJS v8 ＋ Canvas2D 雙渲染器接入圖集、動態特效與星塵氛圍（預估變更 ~350 行，≤ 600 行軟上限）→ 實機對比圖核准 → 更新黃金截圖與 PR 送審。

## 6. 風險與回滾
- 是否變動 `configHash`：否（維持 `f7720505`）。
- 是否影響存檔相容性：否。
- 回滾方式：單純移除 `enemies-atlas.webp` 呼叫即無縫退回既有向量敵人渲染。
