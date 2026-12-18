# 專案現況快照（Current State Handoff）

<!-- AUTO:BEGIN — 本區由 `npm run handoff` 自動產生，請勿手改 -->
- **快照時間**：2026-12-16（目前分支 `feat/m313-wave-pacing-tuning`）
- **main 最新合併**：`e071281 feat(m312): 升級全 11 種敵人 2.5D 精繪立繪圖集、動態回饋與深空星塵氛圍（路線 B+） (#42)`
- **CONFIG_HASH**：`53640dd2`
- **L2 單元測試檔**：17 個（`tests/unit/*.test.ts`）
- **最近合併 PR**：#42 m312、#41 m311、#40 m310b、#39 m310a、#38 m39c、#37 m39b
<!-- AUTO:END -->

## 目前狀態（人工撰寫）
- **軌道**：Track B（規格驅動正式期）
- **里程碑**：M3 完成（含插單 M3.5 玩法 2.0、M3.6 手機觸控 2.0、流程改善 v2、M3.7 星圖解鎖館、M3.8 `src/main.ts` 拆分、M3.9 2.5D 斜俯視立體化、M3.10 高台自然屏障與高地戰術、M3.11 無盡模式、M3.12 美術與敵人精裝升級、M3.13 戰鬥節奏與波次手感調校）。詳見 `milestone-tracker.md`。
- **剛完成**：插單 **M3.13《戰鬥節奏與波次手感調校》**（Spec `docs/specs/m313-wave-pacing-tuning.md`，分支 `feat/m313-wave-pacing-tuning`）：全 11 種敵人移速下調約 15%（`GRUNT 1.35 → 1.15`、`baselineGruntSpeed: 1.15`、Boss 維持 `≥ 0.85`）、主線 30 波生成間隔拉大 3x–4.5x（`0.28–0.85s`）並錯開群組延遲、非 Boss／先驅單波怪量 `+30%`、單體血量 `+2%～+16%`（無盡模式 W11+ 同步增怪／增血／拉大間隔），`CONFIG_HASH` 鎖定為 `53640dd2`（`N=200` 嚴格平衡 **18/18 全綠**）。

## 下一步唯一行動（Next Single Action）
- 完成 M3.13 PR CI 綠燈＋獨立 Gate 4 QA `APPROVE` 並合併至 `main` 後，正式啟動 **M4 Beta（Steam 整合與全壓測）**：撰寫 M4 Gate 2 規格（Electron + `steamworks.js` 成就／Steam Cloud／Overlay、Steam Deck 1280×800 適配、多語系繁中／簡中／英／日、Web Demo 裁切版與長時長 Bot 壓測）。

## 已知風險
- **開發期測試鬆綁（2026-12-16 人類核准）**：為加速內容擴充與手感迭代，保留 L1（型別/Lint/Build）、L2 功能性測試與結構健全檢查、L4 Fuzz Monkey 崩潰壓測與 L5 E2E 功能流為必擋 CI；**L3 平衡模擬改為報表模式（不加 `--strict`）**、移除 `CONFIG_HASH` 與波次細部數值鎖、L5 黃金截圖像素比對改為手動啟用（`npm run test:visual:snapshots`）。待內容豐富並進入 M5 RC 凍結期時可隨時以 `npm run test:balance:strict` / `test:balance:1000` 重新啟用嚴格門檻。
- **`CONFIG_HASH 53640dd2`**：`N=200`（CI 嚴格門檻）**18/18 全綠**（勝率 `39.5%`、均餘血 `8.32 HP`、五色極差 `11.35%`、Map 3 極差 `8.75%`、非 Boss 單波死亡占比 `11.57%`、場均擊殺 `334.7`、核心上限 `58.57%`、遺物上限 `74.29%`）。
- CI 的 L3 只驗證「建築師、A0」；其他 3 位領主與 A1–A10 **沒有自動平衡驗證**（nightly 矩陣暫不啟用，人類決定）；需要時可手動執行 `npx tsx tests/sim/run-balance.ts --lord=<id> --ascension=<n>`。
- `src/main.ts` 已透過 **M3.8**（6 個小 PR，均 ≤ 550 行）由 2,481 行拆分至 1,262 行，6 大 UI／輸入職責已完全獨立於 `src/ui/*.ts`。
- M3.6 沒有走 Gate 2 就合併（已事後補記 Spec）。
