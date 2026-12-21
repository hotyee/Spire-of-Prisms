# Spire of Prisms — 實戰開發護欄（自 PR #55–#71 沉澱）

1. **流派專屬規則必須走單一閘門，且先賦值 `schoolId` 再抽卡**：
   - 任何流派禁用的石板／地貌卡（例如 Sculptor 禁用 `slate_sniper`、`slate_purity`、`vein`、`ancient_prism`），須在底層建立函式（如 `createTerraformCard`）統一攔截，不可依賴呼叫端自行過濾（含明確傳入 `opts.slateId`、overflow 獎勵與事件）。
   - 初始化 `GameState` 時（如 `createSpireRunState`），`base.schoolId` 必須在**任何**起始手牌／RNG 抽卡之前賦值（PR #71）。

2. **地形與實體雙寫不變量要雙向守門**：
   - 凡改變 `state.tiles[k]` 為可建塔地塊的操作（如 `plateau` 升格），須同步 `delete state.terrain[k]`。
   - 凡生成新塔／鏡像回聲／候選檢查的入口（`getValidMirrorTarget`、`previewCandidatePlacement`），須同時檢查 `state.terrain[k]` 是否為非 `vein` 特殊地形。
   - 非祭壇地貌卡在 `PLACE_5` 須拒絕覆蓋既有 `state.candidates` 格位（PR #70、`seed=411830`）。

3. **調平衡前先驗證「流派專用 Bot + 機制參與指標」**：
   - 通用 Bot 會讓機制特殊流派失真（例：`prism_weaver` 曾虛高 `80%`，拆分策略後真實基線為 `55%`）。
   - 新增或調整流派時，同步維護 `tests/bots/strategies/*.ts` 與對應指標（`echoTowers`、`mixedColorTowers`、`refractionTowers`、`fusedTerrainCount`），確認 Bot 真的在玩該流派核心循環再改數值（PR #70）。

4. **零寶石流派必須對齊「迷宮建設節奏」**：
   - 正常流派每波五選一選 1 塔會天然產生 4 面牆；不走 `PLACE_5` 的流派（如 Sculptor）若無免費 `PREP` 建牆或等效造路手段，會喪失核心迷宮玩法（PR #71）。

5. **手機 390px 直向 UI 與 L5 視覺回歸紀律**：
   - 浮動導引（`.ftue-guide`）一律 `pointer-events: none`（僅關閉鈕可點），並避開頂部 HUD、`#btn-board-undo` 與底部 dock；`.hud-pills` 需允許換行防截斷（PR #66 / #69）。
   - CI 已啟用 `CHECK_VISUAL_SNAPSHOTS=1`（9 張黃金截圖）；改 UI/樣式須同步確認 `01-mobile-portrait-board.png`，且未經人類核准禁止 `--update-snapshots`（PR #68）。

6. **CLI 與測試加速小抄**：
   - `gh pr create` / `gh pr edit` 的 `--body` 若含反引號，一律使用單引號 `'...'` 或 heredoc，避免 bash 誤當指令執行（exit 126）。
   - 若 `gh pr create` 提示需先 push，明確加上 `--head <branch> --base main`。
   - 重現 L3 失敗勿用單執行緒 `npx tsx -e` 連跑 200 場；改用多核 `npm run test:balance` 或平行切分區段。
