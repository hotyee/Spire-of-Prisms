# 里程碑進度總表（Track B Milestone Tracker）

> **Spire of Prisms** 的里程碑與舊 Hex Gem TD 編號分開計算。藍圖見 `docs/design/spire-of-prisms-blueprint.md`。

| 里程碑 | 目標定義 | 核心交付項目 | 狀態 | Gate 紀錄 |
| :--- | :--- | :--- | :---: | :--- |
| **繼承：Hex Gem TD 引擎歷史** | Track A、M0–M3.13、舊 M4/M5 規劃 | 六角尋路、Headless Core、L1–L5 CI、PixiJS 2.5D、寶石／覺醒／遺物、手機觸控、無盡模式等（完整表見下方〈附錄〉） | ✅ 繼承 | 舊專案 Gate 紀錄；舊 M4（Steam）與 M5 **未繼承**，見下方 M5+ 草案 |
| **Spire M1** | 專案啟動與引擎底盤移植 | 獨立 repo、移植精簡核心、移除舊關卡制、L1–L2 CI | ✅ 完成 | commit `548a76b`（無獨立 PR／Spec） |
| **Spire M2** | 尖塔路線圖 DAG＋動態擴張星盤 | 決定性 3 Act × 9 層 DAG 生成、路線圖 UI、`11×9 → 13×11 → 15×13` 擴張 | ✅ 完成 | PR #5 `5f2c784`（CI 綠；⚠️ 無 Gate 2 Spec 紀錄） |
| **Spire M3** | 自造地形、詞綴中繼點、8 種地表法則石板 | 地貌手牌、地形雕塑卡、★ 詞綴中繼點、8 種石板 | ✅ 完成 | PR #6 `6809b91`（CI 綠；⚠️ 無 Gate 2 Spec 紀錄） |
| **Spire M4** | 非戰鬥節點、奇遇事件、Seed 分享碼與歷史通關殿堂 | 10 個星界奇遇事件、稜鏡黑市地貌卡（#7）、結構化 Seed 分享碼（`SOP-A<n>-<LORD>-<B36>` 與 `?seed=` 連結）、歷史通關殿堂（`hall_of_fame` 30 筆＋一鍵復盤） | ✅ 完成 | PR #7 `a35d4e9`；收尾 PR #10 `3db636e`（Gate 2 Spec `spire-m4-seed-and-hall-of-fame.md`；L1–L5 CI 全綠） |
| **Spire M4.1**（插單） | 主選單與設定 UI 清理 | 移除舊版第一章／第二章 12 關卡與「經典關卡模式／全部關卡開放」，改放 Spire 4 位領主＋Ascension 0–10（100% 開放），同步更新 Playwright E2E | ✅ 完成 | PR #11 `87fa42e`（輕量 QA；L1–L5 CI 全綠） |
| **Spire M5-A** | Spire L4 Bot 防軟鎖壓測與 L3 平衡模擬改造 | L4 Fuzz/Heuristic 與 L3 預設切換 Spire（`--mode=legacy` 保留）、Spire 核心不變量、修復黑市 `terraform` 商項驗證與 `chasm` 殘留石板 Bug、200 場 Spire 遙測報表（0 軟鎖／0 崩潰） | ✅ 完成 | Gate 2 核准（Spec `spire-m5a-bot-and-sim.md`）；PR #9 `b6a4ff2`（CI 全綠） |
| **Spire M5-B1** | 熟練級 Bot ＋ 中繼點上限 3 | 中繼點上限 `MAX_SPIRE_CHECKPOINTS = 3`＋溢出轉為「隨機祭壇石板＋+45G」、Bot 新增覺醒／專精深化／開第 4 槽／鎖珠重骰／目標模式、200 場熟練 Bot A0 基線（勝率 93.5%） | ✅ 完成 | Gate 2 核准（Spec `spire-m5b-balance-and-pacing.md`）；PR #12 `b0230d2`（CI 全綠） |
| **Spire M5-B2** | 數值平衡校準 ＋ `--strict` 門檻 | 普通戰地貌／石板掉落率 `50% → 25%`、Act 1–3 曲線（`baseHp: 92, exp: 1.235, elite: 1.58, boss: 15/18/22`）、五色平衡（紫塔調整、紅／綠／藍微調）、恢復 Spire A0 `--strict` 門檻＋鎖定新 `CONFIG_HASH 3e4b4752` | ✅ 完成 | Gate 2 核准（Spec `spire-m5b-balance-and-pacing.md`）；PR #13 `ac4250e`（`test:balance:strict` N=200 ✅ 勝率 `50.0%`、五色極差 `9.76%`） |
| **Spire M5-C** | 資料驅動化與資產清單同步 | 抽離 `RUNIC_SLATE_META`（8 石板）、`CHECKPOINT_AFFIX_META`（5 詞綴）、7 地形卡與 10 星界事件文案至 `src/data/spire.json`＋`src/data/spire-schema.ts`（Zod 驗證）；更新 `asset-manifest.yaml` 至 Spire / `3e4b4752` | ✅ 完成 | Gate 2 核准（Spec `spire-m5c-data-driven-and-cleanup.md`）；PR #14 `01b21bc`（CI 全綠） |
| **Spire M5-D1** | 新手引導 FTUE ＋ 色盲符號輔助 | 前 3 層漸進式非侵入引導卡（選路／拉路徑／開戰／地貌手牌，可略過與設定重開）；設定新增「🎨 色盲符號輔助」（五色專屬幾何符號 ▲◆●■✦） | ✅ 完成 | Gate 2 核准（Spec `spire-m5d-ftue-bgm-polish.md`）；PR #15 `b264653`（輕量 QA；CI 全綠） |
| **Spire M5-D2** | Act 1–3 動態 BGM ＋ 星盤擴張演出 | `SoundEngine.setBgmAct(1\|2\|3)` 隨章節微調音高／濾波明暗＋Act 1→2→3 星盤解封星輝橫幅動畫與 `awakening` 音效 | ✅ 完成 | Gate 2 核准（Spec `spire-m5d-ftue-bgm-polish.md`）；輕量 QA |
| **Spire M5-E** | 六邊形星盤重設計＋玩家選擇式擴張 | r=5 正六邊形（91 格）、左上入口→右下出口（大門隨邊界外移）、21×21 座標網格、擴張形狀池（全周環／單側翼×6／長軸／側腰）三選一＋額外五選一；切 E1 幾何／E2 擴張系統／E3 平衡／E4 UI | ✅ 完成 | Gate 2 核准（Spec `spire-m5e-expansion-choice.md`）；PR #18–#21（`dde411b`，CI 全綠；N=1000 strict ✅ 57.4% / 色差 8.39%） |
| **Spire M6** | 《斷光紀》世界觀、黃銅星象儀美術升級與 HUD 減法 | 色票／材質與 Act 1–3 雲海＋星象外環（M6-A）、HUD 減法與單色 SVG 圖示（M6-B）、標題主視覺與精簡劇情文案（M6-C） | ✅ 完成 | Gate 2 核准（PR #22–#25 `f9fdb3c`，CI 全綠；輕量 QA） |
| **Spire M6.1**（插單） | 主視覺資產導入、滿版星軌星座路線圖、雲海棋盤底圖 | `title-keyart.webp` 滿版左側無框標題頁、`cloud-backdrop.webp` 雲海棋盤透明背景＋加粗黃銅刻度外環、`spire-map.ts` SVG 黃銅星軌＋圓形徽章節點（移除過時 `11×9` 文字） | ✅ 完成 | PR #26 `dc4a922`（CI 全綠；輕量 QA） |
| **Spire M6.2**（插單） | 棋盤雕刻石板材質與琥珀光流路徑 | `textures.ts` 決定性霧面石板顆粒＋微裂縫＋舊黃銅鑲線、裂隙入口／金色塔心聖壇紋章、PixiJS＋Canvas2D 雙層琥珀光流路徑 | ✅ 完成 | PR #27 `c9fccb1`（CI 全綠；輕量 QA） |
| **Spire M6.3**（插單） | 尖塔主視覺開場動畫 | `intro-cinematic.ts` 重用 `title-keyart.webp`：慢速推鏡、雙層旋轉黃銅星象環、五色稜鏡折射光束、襯線標題浮現、點擊／按鍵即略過（`?testMode=1` 與 `prefers-reduced-motion` 自動略過） | ✅ 完成 | PR #28 `5fa2387`（CI 全綠；輕量 QA） |
| **Spire M6.4**（插單） | 兩段式極簡標題頁＋四學派展示頁 | 第一屏只留主視覺＋標題＋極簡主選單（踏入折光塔／選擇學派與難度／殿堂／設定）；四張學派代表色展示卡、Ascension、種子碼收進獨立彈層 | ✅ 完成 | PR #29 `07c538f`（CI 全綠；輕量 QA） |
| **Spire M7** | 四大登塔學派徹底重設計（《殺戮尖塔》級差異化） | `tinker` 原典修補匠（基準教學）、`mirror` 鏡像對稱師（鏡軸虛影牆／塔）、`resonance` 共鳴鍊成師（合成免費補抽）、`sculptor` 萬象刻紋師（無寶石・純地貌機關流）；切 M7-A/B/C/D | ✅ 完成 | Gate 2 核准（PR #30 `918d080`）；PR #31–#35（`1860cce`，CI 全綠） |
| **Spire 2.0（M8–M20）** | 星盤大重鑄：三原色折光／外環星門／21 層（3×7）／彈性熔解／雙態石板／36 遺物／12 動態事件／新學派 `prism_weaver` | M8–M20（#36–#56 全合併：單一 Spire 2.0 規則、折光接通戰鬥、T1 純度保底、自由調色、乾淨擴張、新增學派文檔、支柱與 30 流派概念庫、新學派 **`prism_weaver` 折光調色師** 取代 `resonance`；N=20 A0 0 崩潰／85% 勝率）；PR #57–#58 修復重開流程與三原色掉落／抽牌節奏 | ✅ 完成 | Gate 2 核准；PR #36–#58 全合併 |
| **Refactor R1–R5**（插單） | 全專案重構與舊版清理 | 扁平化所有 `isSpire2Mode` / `state.spire2Mode` 死分支（R1 #59、R2 #60）；移除退役 `resonance` 遺物／事件／輔助函式與對應舊測試（R3 #61、R4 #62）；抽取共用折光染色 helper `getTowerRefractionTintHex` 至 `src/render/theme.ts`（R5 #63）；移除 `LEGACY_LORD_TO_SCHOOL` 與 `'resonance'` 型別（#64） | ✅ 完成 | PR #59–#64 全合併（`edb7d44`，CI 全綠） |
| **QA & 視覺回歸基線**（插單） | Spire 2.0 E2E 重寫、像素級黃金截圖、手機 390px 排版修正 | 移除 `startNewRun` 並重寫全 E2E 為 Spire 2.0（#65）；補齊非戰鬥節點／四流派／熔毀／手機兩段觸控（#67，49/49 green）；CI 啟用 `CHECK_VISUAL_SNAPSHOTS=1` 9 張黃金截圖（#68）；修正 390px `.ftue-guide` 與 `.hud-pills`（#66、#69） | ✅ 完成 | PR #65–#69 全合併（`f495c1a`，CI 全綠） |
| **Bot 流派策略拆分 & Sculptor 修正**（插單） | 四流派獨立 Bot、地形不變量修補、Sculptor 石板淨化與免費建牆 | 拆出 `tests/bots/strategies/` 四流派策略＋機制參與指標，順手修補 `tower-on-mire` 地形不變量（#70）；封堵 Sculptor 純塔石板／地貌卡／事件全漏口並新增每波 `PREP` 4 格免費建牆造迷宮（#71） | ✅ 完成 | PR #70–#71 全合併（`d0bb300`，CI 全綠） |
| **Spire 2.0 深度收斂與平衡**（插單） | 《斷光紀》美術擴充、9 章節 Boss、純路徑中繼點、10 雙態石板、3 狀態收斂與 Sculptor 擊殺管線 | P1–P8 權威總表（#93）、純原色零異常＋劇毒／緩速／易傷 3 狀態（#94–#96）、修復 Sculptor 地形擊殺管線與 Bot 祭壇盲點＋Boss 燒傷 `11.5%`（#97–#98）、藍寶石／舊 `mirror` 調平（#99） | ✅ 完成 | PR #79–#99 全合併（CI 全綠） |
| **折光稜鏡師 `prism_lens`**（插單） | 以 `prism_lens` 取代鏡像對稱師 | Gate 2 Spec（#100）、核心與資料（#101）、雙渲染箭頭＋多段折線預覽＋桌面／手機免費旋轉（#102）、Bot 自動轉鏡尋優與 N=200 A0 71.5% 基準（#103） | ✅ 完成 | Gate 2 核准；PR #100–#103 全合併（`e5a6c27`，`CONFIG_HASH e1500c79`） |
| **學派立繪 & 全頁面極簡圖示化**（插單） | 四學派立繪導入＋極簡零文字圖示化 UI＋留白收緊 | 四學派《斷光紀》立繪套用至標題／HUD（#104–#105）；極簡圖示化 Gate 2 Spec（#106）、PR-1～PR-4（#107–#110）、留白收緊 `sidebar 276px` 與 7 張核准黃金截圖更新（#111） | ✅ 完成 | Gate 2 核准；PR #104–#111 全合併（`98775f7`，L1/L2/L5 CI 全綠） |
| **純空間法則石板 × 方案 B 刻紋師**（插單） | 拔除地形與隱藏反應、11 張零直傷空間石板（5 路徑＋6 祭壇）、方案 B 刻紋師（寶石塔＋免費搬移石板＋空間失衡）＋乾淨擴張（取代 PR #144） | Spec `spatial-slates-and-sculptor-b.md`（PR-1 `#145` ✅ → PR-2 `#146` ✅ → PR-3 `#147` ✅） | ✅ 完成 | 6 流派 `N=200` 全數 `57.5%–88.5%`（`sculptor 67.5%`）；`CONFIG_HASH 9be4898d` |
| **徹底清除 Spire 地形殘留**（插單） | 移除 6 張退役地形卡、融合地形、`terrainCoreLevel`、`PLACE_SCULPTOR_WALL`、`spawnExpansionLandmarks`、`terrain` 獎勵與 Spire 地形文案；重製 Boss 遺物 `S2R-B02` 為石板強化；保留經典 `!state.spire` 地圖相容與存檔自動遷移 | PR `#148` `0965d3a` | ✅ 完成 | `CONFIG_HASH 0e5770b5`；L1–L5 CI 全綠 |
| **中繼點改為 2 / 1 / 1**（插單） | 調整 Spire 中繼點發放節奏為 Act 1 開局 2、Act 2 擴張 +1、Act 3 擴張 +1（總計維持 4 顆，零其他來源） | PR `#149` `12a8407` | ✅ 完成 | `CONFIG_HASH 0e5770b5`；L1–L4 CI 全綠（`64.5%`） |
| **方案 A 跨章節步長＋凍結／真傷清理**（插單） | 修正 `buildSpireWaveDef` 改用 `floorsPerAct`（消除跳 2 層斷層）；Spire 2.0 封鎖舊 `RL-18`、`BOSS_PALEASTRAL` 改 `stunRemaining`、黃晶停頓互動 `PHASER`／`BOSS_PRISMDEVOURER`；清理過時文案 | PR `#150` `8bdb68d` | ✅ 完成 | `CONFIG_HASH b335bced`；L1–L4 CI 全綠（`91%`） |
| **怪物七色軟剋制深化 × 新怪 × 新詞綴（#3 PR-A）**（插單） | 紅 `2×` 燒盾、橙無視護盾、藍重置加速、`JUGGER` 硬化／紫清空；新增 `CHANTER`、`PRISM_SHELL`、`hardened_carapace`、`kinetic_rush`、3 軍團；校準坡度 `1.255`＋`1/1.15/1.42`；補齊 PR #149 黃金截圖與 E2E | PR `#151` `be9b94d` | ✅ 完成 | `CONFIG_HASH 558d12fb`；L1–L5 CI 全綠（`68%` / 色差 `4.32%`） |
| **新怪立繪打包與狀態疊加視覺（#3 PR-B）**（插單） | 打包 `CHANTER`／`PRISM_SHELL` 2.5D 立繪進 `enemies-atlas.webp`；PixiJS＋Canvas2D 補齊詠唱進度環、稜鏡結晶環、硬化護甲菱點與易傷穿盾框；擴充 M3.16 E2E | PR `#152` `3f54b06` | ✅ 完成 | `CONFIG_HASH 558d12fb`；L1/L2/L5 CI 全綠 |
| **Spire 2.0 Ascension 1–10 全面重做（#1）**（插單） | 拔除隱藏 `1+asc×0.08` 疊乘；A1–A10 全對齊營地、黑市、詞綴、黃晶停頓、空間石板位移上限、Boss 詞綴與 15 HP；營地 UI 動態顯示 `+5/+3` | PR `#153` `8664e04` | ✅ 完成 | `CONFIG_HASH 97650799`；L1–L5 CI 全綠（A0 `68%` / A5 `64%` / A10 `35%`） |
| **極簡 4 節點星盤瘦身（第一步）**（插單） | 退役 `shrine`/`event`/`campfire`，僅留 `combat`/`elite`/`shop`/`boss`；停用黑市手牌服務；`A3`/`S2R-B01`/`S2R-C06`/`S2R-C10` 改接黑市；舊存檔自動遷移 | Spec `spire-4node-map-streamline.md`；PR `#154` `e8321b8` | ✅ 完成 | `CONFIG_HASH 5518e542`；L1–L5 CI 全綠（舊 Bot A0 `83%` / A5 `70%` / A10 `56%`） |
| **強 Bot v2 ＋ 6 流派×Ascension 矩陣（第二步）**（插單） | 升級啟發式 Bot v2（智慧鑲嵌／折光覆寫／付費重骰／擊殺帶選點／Spire 2.0 遺物評分／流派機關放置與搬移），新增 `test:balance:matrix` 並行矩陣腳本（零 `src/` 改動） | Spec `spire-bot-v2-and-matrix.md`；PR `#155` `af02df2` | ✅ 完成 | `CONFIG_HASH 5518e542`；Bot v2 A0 `96.5%`；6 流派矩陣 A0 `97.5%`／A5 `84.2%`／A10 `72.5%` |
| **普通與菁英關結構重構（第三步-A）**（插單） | 5 陣型拉開差異、菁英單／雙指揮官＋3 怪種聯動編制、修復 `rally` 空詞綴與 `rich`、新增 `synchronized`／`heavy_leak`、Act 1 F3 提前解鎖剋制怪與 Act 2–3 三怪種普通軍團 | Spec `spire-encounter-overhaul.md`；PR `#156` `efb109d` | ✅ 完成 | L1–L4 CI 全綠；A0 `93.3%`／A5 `85.8%`／A10 `69.2%`（`A10 NBoss% 24.5%→34.9%`） |
| **難度／抽池／經濟／Ascension 資料化校準（第三步-B）**（插單） | 抽池／波次／經濟／Ascension 移入 `spire.json`（Zod）並將 `spire`／`spireEncounters` 納入 `CONFIG_HASH`；零噁心調校抽池、坡度、擊殺與過關金幣、A1/A6/A8/A9/A10 與 4 流派微調 | Spec `spire-difficulty-and-pacing-calibration.md`；PR `#157` `e76dcaf` | ✅ 完成 | `CONFIG_HASH b8f18716`；CI 全綠；`test:balance` A0 `69%`（色差 `11.65%`）；矩陣 A0 `71.7%`／A5 `60.8%`／A10 `29.2%` |
| **戰報與迷宮圖一鍵匯出**（插單） | 新增純核心 `formatSpireRunReport`（總覽、遺物、輸出排行、機關／石板、ASCII 六角迷宮圖、`[BOARD_JSON]`）、殿堂自動附存（相容舊存檔）與 3 處複製按鈕（結算／殿堂／局內設定），並刷新受 Step 3A/3B 影響的 4 張核准黃金截圖 | Spec `spire-run-maze-report-export.md`；PR `#160` `4f1819b` | ✅ 完成 | `CONFIG_HASH b8f18716`；CI 5/5 全綠 |
| **金幣收支平衡與遺物 Bug 修復（經濟 PR-A）**（插單） | 保留黑市不限購與固定重骰；瘦身殺怪／清波／無傷金幣與移除跨 Act `30G`；`slate_alchemy` `+1G` 無上限；`S2R-C11` 移除 `+25G`、`C05/C09` 改 `+8G`、`C10` 退 `+6G`；修復 `S2R-C02`/`S2R-C07` 每層首次上限；黑市遺物 `150G`、石板 `75/65G` | Spec `spire-economy-and-relic-expansion.md`；PR `#161` `b018097` | ✅ 完成 | `CONFIG_HASH 79995b84`；CI 全綠（`66%` / 色差 `1.88%`）；矩陣 A0 `65.6%` / A5 `53.3%` / A10 `24.4%` |
| **Spire 2.0 遺物池擴充 +12 件（PR-B）**（插單） | 新增 8 件共通遺物（`S2R-C13..C20`）＋補齊 `ember_mortar`（`S2R-E04..E05`）與 `volt_conductor`（`S2R-V04..V05`），6 學派統一 5 件、單局遺物池擴至 25 件（總池 `42→54`） | Spec `spire-economy-and-relic-expansion.md`；PR `#162` `38d777e` | ✅ 完成 | `CONFIG_HASH 79995b84`；CI 全綠（L3 `57%` / `maxRelic 77.45%` / L4 `7/10`） |
| **乘區統一與白光／光環收斂（M1＋M3）**（插單） | B2（塔面板）＋ B3（遺物／光環）合併單一加算桶、`S2R-C11` 移入 `relicBonus`；`white_prism` 6 異常 `0.70×`；`prism_weaver` 光環 `+12%/+6%`（`S2R-P01` `+18%/+10%`）；保留共享計時器 | Spec `spire-multiplier-unification-m1-m3.md`；分支 `feat/spire-multiplier-m1-m3` | ⏳ 待審（完整 QA） | `CONFIG_HASH 79995b84`；L1–L4 ✅（L3 `47.5%` / `maxRelic 65.38%` / `NBossShare 19.05%` / L4 `5/10`） |
| **Spire M8+（草案，待人類確認）** | 發行準備 | 多語系、Steam／Electron 整合、Web Demo 裁切、實機盲測（沿用舊 M4/M5 構想） | ⬜ 待確認 | — |

> **插單規則**：里程碑中途插入的功能以 `Mx.y` 列登記，必須附 `docs/specs/_template-insert.md` 格式的 Spec（AGENTS.md §3.5）。
> **平衡鎖定**：PR-A `CONFIG_HASH 79995b84`（`test:balance` A0 `N=200` `66%` / 色差 `1.88%` / `monkey 0%`；矩陣 `N=30/cell`：A0 `65.6%` / A5 `53.3%` / A10 `24.4%`；四階段軌跡：PR #155 `97.5/84.2/72.5%` → PR #156 `93.3/85.8/69.2%` → PR #157 `71.7/60.8/29.2%` → 經濟 PR-A `65.6/53.3/24.4%`）。

---

## 附錄：繼承的 Hex Gem TD 里程碑表（封存，僅供查閱）

| 里程碑 | 目標定義 | 核心交付項目 | 狀態 | Gate 紀錄 |
| :--- | :--- | :--- | :---: | :--- |
| **Track A** | 原型驗證（Greybox） | 13×13 六角迷宮、設計 1.5、點石成寶/拆牆、T1–T7 + 方案 A 超載、雙圖試玩版（commit `44a694d`） | ✅ 完成 | Gate 1 (Fun Gate) 2026-12-09 通過 |
| **M0** | **骨架與防護網** | `src/core/` 模組拆分、`src/data/*.json` + Zod、`GameCommand`/Replay/`hashState`/Invariants、`GameRenderer`/`PlatformAdapter` 接縫、L1–L4 自動化 CI | ✅ 完成 | Gate 2/3/4/5 全通過（PR #8 + PR #9 修復打包，commit `acc8f37`） |
| **M1** | **垂直切片（Vertical Slice）** | 完整開始→遊玩→存檔續玩→結算→重來主循環、主選單/設定基礎、Playwright L5 無頭截圖與 Golden Baselines（16:9 & 16:10） | ✅ 完成 | Gate 2/3/4/5 全通過（PR #11，獨立 QA 複審 `APPROVE`，commit `5316c08`） |
| **M2** | **Alpha（功能與內容核心齊全）** | 3 張地圖 × 10 波（含 Map 3 稜鏡吞噬者與跨圖選圖詞條）、完整 18 規則核心 + 16 遺物、4 開局領主、12 格平滑天賦樹（≤18%）、Ascension 1–10、L3 1,000 場平衡模擬達標 | ✅ 完成 | Gate 2/3/4/5 全通過；M2-A（PR #13 `4049243`）、M2-B（PR #14 `88aa4dd`）、M2-C（PR #15 `f65d1d1`，`configHash: 5c15e49b` 18/18 嚴格平衡全綠＋獨立 QA `APPROVE`） |
| **M3** | **視覺升級與資產替換** | 美術聖經定稿（風格 A＋C 融合「深空星象稜鏡」）、`asset-manifest.yaml`、渲染層切換 **PixiJS v8（WebGL2/Shader/Bloom/粒子）**、商業手感 5 件套與多層次音效、鎖定黃金截圖基線 | ✅ 完成 | Gate 2 核准（風格 A＋C 融合）；M3-A（PR #16 `45e5ff1`）、M3-B（PR #17 `ddfc1d5`）、M3-C（PR #18 `4216389`） |
| **M3.5**（插單） | **核心玩法 2.0** | M3.5-A 後期金幣經濟 2.0（抽池 Lv.7–8、鎖珠重骰、跨圖稜鏡商行）、M3.5-B 多色煉晶覺醒（7 座覺醒塔、T4+ 第 4 槽）、M3.5-C 立體互動地圖 2.0（4 種互動地形、3 種古代機關） | ✅ 完成 | Spec `m35-gameplay-2-0.md`；PR #19 `ee07fba`、#20 `785f881`、#21 `8b49cda`；`configHash: 1f409615` N=200／N=1,000 嚴格平衡 18/18 |
| **M3.6**（插單） | **手機版與觸控體驗 2.0** | 直向四分頁抽屜、橫向適配、雙指縮放拖曳、兩段式觸控確認、PWA manifest；手機網頁版列為正式平台（ADR-002） | ✅ 完成 | ⚠️ 無 Gate 2（Spec `m36-mobile-touch.md` 事後補記）；PR #22 `f246566`，Gate 4 複審 `APPROVE` |
| **M3.7**（插單） | **星圖解鎖館與核心／遺物精煉** | 8 節點三階「星圖解鎖館（330🌟）」取代數值天賦樹、0 解鎖首局引導、設定「完整體驗模式」非破壞性開關、存檔 v1→v2 全額退星塵遷移、核心 18→12 與遺物 16→12 精煉 | ✅ 完成 | Spec `m37-codex-and-pruning.md`；PR #26 `e81352a`；`configHash: 88a9ace4`（`N=200` 嚴格 18/18 ✅；`N=1,000` 17/18，勝率 `40.3%` 記於已知風險） |
| **M3.8**（插單） | **`src/main.ts` 職責拆分重構** | 零行為變更拆分 `src/main.ts`（2,481→1,262 行）：抽出 `run-modals`、`inspector-panel`、`action-panel`、`touch-preview`、`board-input`、`board-actions`（6 PR，均 ≤ 550 行） | ✅ 完成 | Gate 2 核准（2026-12-15）；Spec `m38-main-modularization.md`；PR #27/#28/#29/#30/#34/#35（最終 `e8ab692`）；輕量 QA |
| **M3.9**（插單） | **2.5D 斜俯視立體化（Oblique 2.5D）** | 斜俯視投影（`yScale = 0.76`）、浮島地磚側壁、深淵內凹、立體石牆峽谷、3D 晶體尖塔＋石質底座＋接觸陰影、地空怪物高度差、Y-Sort 遮擋、PixiJS + Canvas2D 雙渲染器對齊、2.5D／2D 切換（`V`）與 E2E 測試 | ✅ 完成 | Gate 2 核准（2026-12-15）；Spec `m39-25d-perspective.md`；-A（#36 `90691c4`）、-B（#37 `95c3774`）、-C（#38 `5d20a0e`）；輕量 QA |
| **M3.10**（插單） | **高台自然屏障與高地戰術（方案 B）** | 高台地形 `plateau`（`elevation: +1`）阻擋地面怪／飛怪可越過、5 選 1 可蓋塔（`+0` 延長換 `+1` 射程／`+10%` 傷害）、全 3 圖 7 變體雕塑、PixiJS + Canvas2D 2.5D/2D 立體岩台與 `⛰ 高地優勢` UI、L3 平衡驗證 | ✅ 完成 | Gate 2 核准（2026-12-16）；Spec `m310-high-ground-plateau.md`；-A（#39 `d16b8bc`，`CONFIG_HASH de6eb5d7` L3 18/18＋獨立 QA `APPROVE`）、-B（#40 `22c9d4f`，黃金截圖核准）；輕量 QA |
| **M3.11**（插單） | **無盡模式（Endless Mode）** | Map 3 W10 通關後無縫接續 W11+ 測試迷宮極限、指數血量與護甲成長、每 5 波無盡 Boss＋商行獎勵、HUD 動態預告、`highestEndlessWave` 紀錄與存檔相容 | ✅ 完成 | Gate 2 核准（2026-12-16）；Spec `m311-endless-mode.md`；`CONFIG_HASH f7720505`（L3 18/18 全綠、17 支 / 100 項 L2 測試、M3.11 E2E）；完整 QA |
| **M3.12**（插單） | **美術與敵人精裝升級（路線 B+）** | AI 精繪 2.5D 斜俯視去背敵人立繪（11 種基礎/菁英怪＋3 種 Boss，93.2 KB WebP 圖集）、PixiJS v8 ＋ Canvas2D 雙渲染器呼吸／傾斜／狀態染色動態、深空星塵氛圍與黃金截圖更新 | ✅ 完成 | Gate 2 核准（2026-12-16）；Spec `m312-art-and-enemy-sprites.md`；PR #42 `e071281`；輕量 QA |
| **M3.13**（插單） | **戰鬥節奏與波次手感調校** | 全敵人移速約 -15%（`GRUNT 1.15`）、生成間隔拉大 3x–4.5x（`0.28–0.85s`）消除疊影、單波怪量 +30%、單體血量 +2%～+16% 並以 L3 18/18 嚴格校準（主線 30 波＋無盡 W11+ 同步） | ✅ 完成 | 人類核准直接實作合併自測（2026-12-16）；Spec `m313-wave-pacing-tuning.md`；`CONFIG_HASH 53640dd2`（L3 18/18 全綠）；完整 QA |
| **M4** | **Beta（Steam 整合與全壓測）** | **Electron + `steamworks.js`** 封裝（成就、Steam Cloud、Overlay）、Steam Deck 1280×800 適配、多語系（繁中/簡中/英/日）、Web Demo 裁切版（前 1 圖導願望清單）、長時長 Bot 壓測清完 P0/P1 | ⬜ 待啟動 | — |
| **M5** | **Release Candidate（上架準備）** | 全 L1–L5 CI 通過、Windows/Steam Deck 實機通關盲測、資產授權清冊與 Steam 商店素材完備 | ⬜ 待啟動 | — |
