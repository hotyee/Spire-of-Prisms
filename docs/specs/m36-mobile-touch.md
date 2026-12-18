# M3.6 插單 Spec（事後補記）：手機版與觸控體驗 2.0

> [!NOTE]
> 本 Spec 於 2026-12-14 **事後補記**。M3.6 當時沒有走 Gate 2 就實作，並以 PR #22（`f246566`）合併。本文件依 PR #22 描述與 diff 還原範圍，作為日後維護與 L5 的依據；平台定位見 `docs/adr/002-mobile-web-platform.md`。

- **狀態**：已交付（Gate 3／Gate 4 `APPROVE`）；Gate 2 缺席，事後補記
- **插入位置**：M3（M3-C）之後、M4 之前；未延後 M4
- **QA 風險分級**：輕量（`src/core/`、`src/data/`、`tests/sim/` 零變動，`CONFIG_HASH = 1f409615`）

## 1. 為什麼做
Web Demo 是 Steam 願望清單的導流管道，而手機流量佔多數。原本的桌面 HUD 在手機上不可用。

## 2. 範圍
- **範圍內**
  - 兩段式觸控預覽確認，可在設定切換為「單點直放」（預設預覽確認，存檔向後相容）
  - 雙指縮放 `1.0×–2.6×` 與單指拖曳平移；浮動撤銷鈕與縮放鈕；換圖時重置視角
  - 直向（`< 960px`）底部四分頁抽屜；橫向（`max-height: 540px`）側欄；`ResizeObserver` 讓畫布保持等比
  - PWA `manifest.webmanifest` 與 `icon.svg`
- **範圍外**：原生 App、手勢以外的新玩法、核心規則或數值的任何變更

## 3. 驗收（已達成）
- [x] L2：`m36-mobile-camera-and-settings.test.ts`、`storage.test.ts` 設定向後相容
- [x] L5：桌面與 Deck 0 像素回歸；`mobile-responsive.spec.ts` 涵蓋直向 `390×844`、橫向 `844×390`，以及觸控回歸
- [x] Gate 4：2 項 P1 與 5 項 P2 已修復，複審 `APPROVE`

## 4. 事後檢討
- 正式程式碼增刪約 1,600 行（`src/main.ts` +852、`src/style.css` +507），超過 600 行軟上限。依新規應切成：`-A` 鏡頭縮放與拖曳、`-B` 直向／橫向版面、`-C` 兩段式確認與設定。
- `src/main.ts` 已承擔大量輸入與版面邏輯，建議在 M4 前評估拆出 `src/ui/touch.ts` 與 `src/ui/layout.ts`（需另立 Spec）。
