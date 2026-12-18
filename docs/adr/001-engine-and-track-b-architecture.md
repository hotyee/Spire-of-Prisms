# ADR-001：Track B 引擎選型、Steam 發行架構與核心演進策略

- **狀態**：已拍板（2026-12-09）
- **決策者**：創意總監 / 製作人 + Architect

---

## 1. 背景與問題

《稜鏡迷宮（Hex Gem TD）》已於 Track A（commit `44a694d`）通過 **Gate 1（Fun Gate）**，最終商業目標鎖定 **Steam PC / Steam Deck 發行**，並由「1 人創意總監（無引擎視覺編輯器經驗）+ 雲端 AI Coding Agent」協作開發。需要決定：
1. Track B 正式版採用的技術棧與 Steam 封裝方案；
2. 現有 Track A 程式碼是要從零重寫，還是就地模組化重組。

---

## 2. 決策內容

### 決策 A：採用 `TypeScript + Headless Core + DOM HUD + PixiJS v8（M3）+ Electron（M4/M5 Steam）`
1. **核心與介面**：持續以 TypeScript（`strict: true`）+ 原生 DOM/CSS 打造高密度策略 UI（五選一、規則核心背包、動態 Tooltip、多語系 i18n、16:9 & 16:10 自適應）。
2. **渲染層採接縫式演進（`GameRenderer`）**：M0–M2 維持輕量 Canvas2D 灰盒（Greybox First），待 M3 資產期再導入 **PixiJS v8（WebGL2/WebGPU）** 負責寶石 Shader、Bloom 輝光與萬級粒子特效，全程由純程式碼驅動、不依賴人工視覺編輯器操作。
3. **Steam 封裝鎖定 Electron + `steamworks.js`**（M4/M5 實作），並保留 **Cloudflare Pages / itch.io 網頁免費試玩 Demo** 作為 Steam 願望清單導流管道，兩端透過 `PlatformAdapter` 共用 99% 程式碼。

### 決策 B：不選 Godot 4、Unity 與 Tauri 的原因
- **不選 Godot 4**：Godot 最大優勢之一在於開發者進本機編輯器視覺化微調粒子/動畫/Theme，但製作人無編輯器經驗，反而增加本機工具鏈摩擦；且複雜策略 UI 排版與雲端 AI 協作迭代速度明顯慢於 HTML/CSS + TS。
- **不選 Unity**：`.unity` / `.prefab` YAML 無法由 AI 安全編輯，且 GameCI + Unity License 門檻高，單人開發磨耗過重。
- **不選 Tauri（桌面封裝）**：Tauri 依賴作業系統內建 WebView（Win WebView2 / Mac WKWebView / Linux WebKitGTK），在 Steam Overlay 疊加與 Steam Deck / Proton 相容性存在環境差異坑；Electron 雖體積多 ~100MB，但保證全平台一致 Chromium 與穩定 Steam Overlay。

### 決策 C：以「模組化乾淨重組」取代推倒重寫
經實測稽核，Track A `src/core/` 已經滿足零 DOM、零 `Math.random()`、零 `Date.now()` 與固定步長紀律，因此沿用現有 `hotyee/Hex-Gem-TD` 倉儲，於 M0 將 2,015 行單體 `simulation.ts` 拆分為職責單一模組，並把寫死在 `data.ts` 的平衡資料抽離為 `src/data/*.json` + Zod Schema，同時保留全部 Track A 已驗證規則（點石成寶、10G 拆牆、T1–T7 階級、方案 A 4×/5× 合成與 T7 ★超載+1/+2、穿牆幽靈過檢查點全障礙扣血）。

---

## 3. 影響與後續義務

- **M0 立即義務**：必須建立 `src/core/commands.ts`、`src/core/invariants.ts`、`src/core/hash.ts`、`src/data/*.json`、`src/render/renderer.ts`、`src/platform/types.ts` 與 ESLint 邊界守門，確保未來切 PixiJS 與 Electron 時核心零耦合。
- **M4/M5 實機風險控管**：在接上 Electron + `steamworks.js` 後，須於 Windows 實機驗證 `Shift+Tab` Steam Overlay、Steam Cloud 存檔與 Steam Deck 1280×800 畫面比例。
