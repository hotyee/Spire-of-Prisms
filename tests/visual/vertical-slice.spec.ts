import { expect, test, type Page } from '@playwright/test';

const SEED = 42;

// Fixed deterministic candidate coords on Map 1 (adjacent to initial path, non-blocking)
const DRAW_1_COORDS = [
  { q: -2, r: 5 },
  { q: -1, r: 5 },
  { q: 0, r: 5 },
  { q: 1, r: 5 },
  { q: 2, r: 5 },
];

const DRAW_2_COORDS = [
  { q: -2, r: 7 },
  { q: -1, r: 7 },
  { q: 0, r: 7 },
  { q: 1, r: 7 },
  { q: 2, r: 7 },
];

async function attachErrorGuard(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
  return errors;
}

async function openTestMode(page: Page, extraQuery = ''): Promise<string[]> {
  const errors = await attachErrorGuard(page);
  await page.goto(`/?testMode=1&seed=${SEED}${extraQuery}`);
  await page.waitForFunction(() => typeof window.__GAME_DRIVER__ === 'object');
  await page.evaluate(() => document.fonts.ready);
  return errors;
}

const CHECK_SNAPSHOTS = process.env.CHECK_VISUAL_SNAPSHOTS === '1';

test.describe('L5 Visual Regression & Vertical Slice E2E', () => {
  test('01-title-screen renders cleanly with zero console errors', async ({ page }) => {
    const errors = await openTestMode(page);
    expect(await page.evaluate(() => window.__GAME_DRIVER__!.getRendererKind())).toBe('pixi');
    await expect(page.locator('#title-screen')).toBeVisible();
    await expect(page.locator('#btn-title-new')).toBeVisible();
    if (CHECK_SNAPSHOTS) await expect(page).toHaveScreenshot('01-title-screen.png');
    expect(errors).toEqual([]);
  });

  test('02-place5-candidates shows 5 candidate gems, path preview, and Design 1.5 choices', async ({
    page,
  }) => {
    const errors = await openTestMode(page);
    expect(await page.evaluate(() => window.__GAME_DRIVER__!.getRendererKind())).toBe('pixi');
    await page.evaluate(
      ({ seed, coords }) => {
        const drv = window.__GAME_DRIVER__!;
        drv.startNewRun(seed, { lordId: 'architect', ascension: 0 });
        for (const coord of coords) {
          const ok = drv.dispatch({ type: 'PLACE_CANDIDATE', coord });
          if (!ok) throw new Error(`Failed to place candidate at ${coord.q},${coord.r}`);
        }
      },
      { seed: SEED, coords: DRAW_1_COORDS },
    );

    await expect(page.locator('#title-screen')).toBeHidden();
    await expect(page.locator('#btn-confirm-build')).toBeVisible();
    if (CHECK_SNAPSHOTS) await expect(page).toHaveScreenshot('02-place5-candidates.png');
    expect(errors).toEqual([]);
  });

  test('03-combat-tick-120 renders deterministic active wave snapshot at tick 120', async ({
    page,
  }) => {
    const errors = await openTestMode(page);
    expect(await page.evaluate(() => window.__GAME_DRIVER__!.getRendererKind())).toBe('pixi');
    const hash = await page.evaluate(
      ({ seed, draw1, draw2 }) => {
        const drv = window.__GAME_DRIVER__!;
        drv.startNewRun(seed, { lordId: 'architect', ascension: 0 });
        for (const coord of draw1) drv.dispatch({ type: 'PLACE_CANDIDATE', coord });
        drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
        for (const coord of draw2) drv.dispatch({ type: 'PLACE_CANDIDATE', coord });
        drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
        const started = drv.dispatch({ type: 'START_WAVE' });
        if (!started) throw new Error('Failed to start wave 1');
        return drv.stepFrames(120);
      },
      { seed: SEED, draw1: DRAW_1_COORDS, draw2: DRAW_2_COORDS },
    );

    expect(hash).toMatch(/^[0-9a-f]{16}$/);
    if (CHECK_SNAPSHOTS) await expect(page).toHaveScreenshot('03-combat-tick-120.png');
    expect(errors).toEqual([]);
  });

  test('04-tower-inspector renders selected tower range preview and inspector card', async ({
    page,
  }) => {
    const errors = await openTestMode(page);
    expect(await page.evaluate(() => window.__GAME_DRIVER__!.getRendererKind())).toBe('pixi');
    await page.evaluate(
      ({ seed, draw1 }) => {
        const drv = window.__GAME_DRIVER__!;
        drv.startNewRun(seed, { lordId: 'architect', ascension: 0 });
        for (const coord of draw1) drv.dispatch({ type: 'PLACE_CANDIDATE', coord });
        drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
        const ids = drv.getTowerIds();
        if (ids.length === 0) throw new Error('Expected tower to be built');
        drv.dispatch({ type: 'SELECT_TOWER', towerId: ids[0]! });
      },
      { seed: SEED, draw1: DRAW_1_COORDS },
    );

    await expect(page.locator('#panel-inspector')).toContainText('傷害');
    if (CHECK_SNAPSHOTS) await expect(page).toHaveScreenshot('04-tower-inspector.png');
    expect(errors).toEqual([]);
  });

  test('E2E Auto-Save survives page.reload() bit-exact, settings persist, and corrupt save auto-heals', async ({
    page,
  }) => {
    const errors = await openTestMode(page, '&renderer=canvas2d');

    // 1. Start a run, build a tower (triggers auto-save), capture exact state hash
    const hashBeforeReload = await page.evaluate(
      ({ draw1 }) => {
        const drv = window.__GAME_DRIVER__!;
        drv.startNewRun(99);
        for (const coord of draw1) drv.dispatch({ type: 'PLACE_CANDIDATE', coord });
        drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
        return drv.getStateHash();
      },
      { draw1: DRAW_1_COORDS },
    );

    // 2. Open Settings modal, toggle mute, close Settings
    await page.locator('#btn-settings').click();
    await expect(page.locator('#settings-overlay')).toBeVisible();
    await page.locator('#set-muted').click();
    await page.locator('#set-close').click();
    await expect(page.locator('#settings-overlay')).toBeHidden();
    await expect(page.locator('#btn-mute')).toHaveText('🔇');

    // 3. Reload page -> Title screen must offer Continue button
    await page.reload();
    await page.waitForFunction(() => typeof window.__GAME_DRIVER__ === 'object');
    await expect(page.locator('#title-screen')).toBeVisible();
    await expect(page.locator('#btn-title-continue')).toBeVisible();

    // 4. Click Continue -> state hash must match bit-for-bit & mute setting must persist
    await page.locator('#btn-title-continue').click();
    await expect(page.locator('#title-screen')).toBeHidden();
    const afterReload = await page.evaluate(() => ({
      screen: window.__GAME_DRIVER__!.getScreen(),
      hash: window.__GAME_DRIVER__!.getStateHash(),
    }));
    expect(afterReload.screen).toBe('playing');
    expect(afterReload.hash).toBe(hashBeforeReload);
    await expect(page.locator('#btn-mute')).toHaveText('🔇');

    // 5. Inject corrupted active_run save -> reload -> must auto-heal cleanly without crashing
    await page.evaluate(() => {
      window.localStorage.setItem('spire_of_prisms_v1_active_run', '{"version":1,"state":{"mapIndex":0}}');
    });
    await page.reload();
    await page.waitForFunction(() => typeof window.__GAME_DRIVER__ === 'object');
    await expect(page.locator('#title-screen')).toBeVisible();
    await expect(page.locator('#title-notice')).toBeVisible();
    await expect(page.locator('#btn-title-continue')).toHaveCount(0);
    await expect(page.locator('#btn-title-new')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Gate 4 regressions: volume slider preserves DOM & speed, pause syncs on restart/continue, and normal mode randomizes seed', async ({
    page,
    browser,
  }) => {
    const errors = await openTestMode(page, '&renderer=canvas2d');

    // Start a run via driver and bump runtime speed to 4x
    await page.evaluate(
      ({ draw1 }) => {
        const drv = window.__GAME_DRIVER__!;
        drv.startNewRun(123);
        for (const coord of draw1) drv.dispatch({ type: 'PLACE_CANDIDATE', coord });
        drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
      },
      { draw1: DRAW_1_COORDS },
    );
    await expect(page.locator('#btn-speed')).toHaveText('1x');
    await page.locator('#btn-speed').click();
    await page.locator('#btn-speed').click();
    await expect(page.locator('#btn-speed')).toHaveText('4x');

    // P1-1: Open Settings, focus #set-volume, dispatch input -> DOM node stays connected & focused, speed stays 4x
    await page.locator('#btn-settings').click();
    await expect(page.locator('#settings-overlay')).toBeVisible();
    const sliderState = await page.evaluate(() => {
      const slider = document.getElementById('set-volume') as HTMLInputElement | null;
      if (!slider) throw new Error('Missing #set-volume');
      slider.focus();
      slider.value = '50';
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      return {
        stillConnected: slider.isConnected,
        activeId: document.activeElement?.id ?? '',
        labelText: document.getElementById('set-vol-label')?.textContent?.trim() ?? '',
        speedText: document.getElementById('btn-speed')?.textContent?.trim() ?? '',
      };
    });
    expect(sliderState.stillConnected).toBe(true);
    expect(sliderState.activeId).toBe('set-volume');
    expect(sliderState.labelText).toBe('50%');
    expect(sliderState.speedText).toBe('4x');
    await page.locator('#set-close').click();
    await expect(page.locator('#settings-overlay')).toBeHidden();

    // P1-2: Pause -> Restart resets #btn-pause; Pause -> Menu -> Continue resets #btn-pause
    await page.locator('#btn-pause').click();
    await expect(page.locator('#btn-pause')).toHaveText('▶ 繼續');
    await expect(page.locator('#btn-pause')).toHaveClass(/btn-active/);

    await page.locator('#btn-restart').click();
    await expect(page.locator('#btn-pause')).toHaveText('⏸ 暫停');
    await expect(page.locator('#btn-pause')).not.toHaveClass(/btn-active/);

    // Build one tower so auto-save exists for Continue flow
    await page.evaluate(
      ({ draw1 }) => {
        const drv = window.__GAME_DRIVER__!;
        for (const coord of draw1) drv.dispatch({ type: 'PLACE_CANDIDATE', coord });
        drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
      },
      { draw1: DRAW_1_COORDS },
    );
    await page.locator('#btn-pause').click();
    await expect(page.locator('#btn-pause')).toHaveText('▶ 繼續');
    await page.locator('#btn-menu').click();
    await expect(page.locator('#title-screen')).toBeVisible();
    await page.locator('#btn-title-continue').click();
    await expect(page.locator('#title-screen')).toBeHidden();
    await expect(page.locator('#btn-pause')).toHaveText('⏸ 暫停');
    await expect(page.locator('#btn-pause')).not.toHaveClass(/btn-active/);

    // Volume setting (50%) persisted in localStorage
    const savedVolume = await page.evaluate(() => {
      const raw = window.localStorage.getItem('spire_of_prisms_v1_settings');
      return raw ? (JSON.parse(raw) as { volume?: number }).volume : null;
    });
    expect(savedVolume).toBe(0.5);
    expect(errors).toEqual([]);

    // P1-3: Normal mode (no ?testMode=1, no ?seed=) generates random seeds across fresh sessions
    const sessionSeeds: number[] = [];
    for (let i = 0; i < 3; i++) {
      const ctx = await browser.newContext();
      const freshPage = await ctx.newPage();
      const freshErrors = await attachErrorGuard(freshPage);
      await freshPage.goto('/?renderer=canvas2d');
      await expect(freshPage.locator('#btn-title-new')).toBeVisible();
      await freshPage.locator('#btn-title-new').click();
      await expect(freshPage.locator('#title-screen')).toBeHidden();
      const seed = await freshPage.evaluate(() => {
        const raw = window.localStorage.getItem('spire_of_prisms_v1_active_run');
        if (!raw) return null;
        return (JSON.parse(raw) as { state?: { seed?: number } }).state?.seed ?? null;
      });
      expect(typeof seed).toBe('number');
      expect(Number.isSafeInteger(seed)).toBe(true);
      expect(seed!).toBeGreaterThan(0);
      expect(seed!).toBeLessThanOrEqual(0xffffffff);
      sessionSeeds.push(seed!);
      expect(freshErrors).toEqual([]);
      await ctx.close();
    }
    expect(new Set(sessionSeeds).size).toBeGreaterThan(1);
  });

  test('M3.14/M3.21 E2E: 12-Stage Campaign selector (Ch.1 + Ch.2), 3-star Victory unlock, unlockAllStages setting toggle & corrupt meta auto-heal', async ({
    page,
  }) => {
    const errors = await openTestMode(page, '&renderer=canvas2d');

    // 1. Fresh Title Screen: 12 stages rendered (7 Ch.1 + 5 Ch.2); Stage 1 enabled, Stage 2..12 locked; 0/36 stars
    await expect(page.locator('[data-map-id]')).toHaveCount(12);
    await expect(page.locator('[data-map-id="map_1_vein"]')).toBeEnabled();
    await expect(page.locator('[data-map-id="map_2_canyon"]')).toBeDisabled();
    await expect(page.locator('[data-map-id="stage_8_mirror_hall"]')).toBeDisabled();
    await expect(page.locator('#title-stars-pill')).toHaveText('⭐ 0 / 36');

    // 2. Start Stage 1 -> all core player tools (Lock/Transmute) unlocked from Stage 1, 15 waves
    await page.locator('#btn-title-new').click();
    await expect(page.locator('#hud-wave')).toHaveText('1 / 15');
    await expect(page.locator('#map-subtitle')).toContainText('Stage 1');
    await page.evaluate(
      ({ draw1 }) => {
        const drv = window.__GAME_DRIVER__!;
        for (const coord of draw1) drv.dispatch({ type: 'PLACE_CANDIDATE', coord });
      },
      { draw1: DRAW_1_COORDS },
    );
    await expect(page.locator('#btn-lock-candidate')).toBeVisible();
    await expect(page.locator('#btn-transmute')).toBeVisible();

    // 3. Trigger Stage 1 full-HP Victory -> ★★★ + Stage 2 unlocked
    await page.evaluate(() => {
      const drv = window.__GAME_DRIVER__!;
      drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
      drv.triggerVictoryForTest();
    });
    await expect(page.locator('#victory-stars-box')).toContainText('★★★');
    await expect(page.locator('#victory-stars-box')).toContainText('Stage 2');
    await page.locator('#btn-back-title').click();

    // 4. Reload -> Stage 2 is now unlocked & 3/36 stars persisted; Stage 3 still locked
    await page.reload();
    await page.waitForFunction(() => typeof window.__GAME_DRIVER__ === 'object');
    await expect(page.locator('#title-stars-pill')).toHaveText('⭐ 3 / 36');
    await expect(page.locator('[data-map-id="map_2_canyon"]')).toBeEnabled();
    await expect(page.locator('[data-map-id="map_2_narrow_gold"]')).toBeDisabled();

    // 5. Open Settings and toggle "全部關卡開放" ON -> all 12 stages enabled; select Stage 12 (Ch.2, 30W) and start
    await page.locator('#btn-title-settings').click();
    await expect(page.locator('#set-unlock-all-stages')).toHaveText('🔒 循序解鎖');
    await page.locator('#set-unlock-all-stages').click();
    await expect(page.locator('#set-unlock-all-stages')).toHaveText('🔓 已全部開放');
    await page.locator('#set-close').click();

    await expect(page.locator('[data-map-id="map_3_prism_sanctum"]')).toBeEnabled();
    await expect(page.locator('[data-map-id="stage_12_astral_ring"]')).toBeEnabled();
    await page.locator('[data-map-id="stage_12_astral_ring"]').click();
    await page.locator('#btn-title-new').click();
    await expect(page.locator('#title-screen')).toBeHidden();
    await expect(page.locator('#map-subtitle')).toContainText('Stage 12');
    await expect(page.locator('#hud-wave')).toHaveText('1 / 30');

    // 6. Corrupt meta_progression -> reload -> auto-heals cleanly without crashing
    await page.evaluate(() => {
      window.localStorage.setItem('spire_of_prisms_v1_meta_progression', '{"version":2,"stardust":-5}');
    });
    await page.reload();
    await page.waitForFunction(() => typeof window.__GAME_DRIVER__ === 'object');
    await expect(page.locator('#title-notice')).toBeVisible();
    await expect(page.locator('#title-stars-pill')).toHaveText('⭐ 0 / 36');
    expect(errors).toEqual([]);
  });

  test('M3-B E2E: PixiJS v8 WebGL2 renders deterministic combat, enforces zero testMode shake, persists Screen Shake toggle & supports Canvas2D switch', async ({
    page,
  }) => {
    // 1. Default route without renderer=canvas2d initializes real PixiJS v8 WebGL2
    const errors = await openTestMode(page, '');
    const initialRenderer = await page.evaluate(() => window.__GAME_DRIVER__!.getRendererKind());
    expect(initialRenderer).toBe('pixi');

    // 2. Build 2 towers, step 120 combat frames, verify non-blank deterministic WebGL2 frame & 0 shake in testMode
    const run1 = await page.evaluate(
      ({ seed, draw1, draw2 }) => {
        const drv = window.__GAME_DRIVER__!;
        drv.startNewRun(seed, { lordId: 'architect', ascension: 0 });
        for (const coord of draw1) drv.dispatch({ type: 'PLACE_CANDIDATE', coord });
        drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
        for (const coord of draw2) drv.dispatch({ type: 'PLACE_CANDIDATE', coord });
        drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
        drv.dispatch({ type: 'START_WAVE' });
        const hash = drv.stepFrames(120);
        const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
        return {
          hash,
          shake: drv.getLastShakeOffset(),
          dataUrl: canvas.toDataURL('image/png'),
        };
      },
      { seed: SEED, draw1: DRAW_1_COORDS, draw2: DRAW_2_COORDS },
    );

    expect(run1.hash).toMatch(/^[0-9a-f]{16}$/);
    expect(run1.shake).toEqual({ x: 0, y: 0 });
    expect(run1.dataUrl.length).toBeGreaterThan(2000);

    // Repeat exact same deterministic run -> identical state hash & identical WebGL2 canvas frame
    const run2 = await page.evaluate(
      ({ seed, draw1, draw2 }) => {
        const drv = window.__GAME_DRIVER__!;
        drv.resetRun(seed, { lordId: 'architect', ascension: 0 });
        for (const coord of draw1) drv.dispatch({ type: 'PLACE_CANDIDATE', coord });
        drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
        for (const coord of draw2) drv.dispatch({ type: 'PLACE_CANDIDATE', coord });
        drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
        drv.dispatch({ type: 'START_WAVE' });
        const hash = drv.stepFrames(120);
        const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
        return {
          hash,
          dataUrl: canvas.toDataURL('image/png'),
        };
      },
      { seed: SEED, draw1: DRAW_1_COORDS, draw2: DRAW_2_COORDS },
    );
    expect(run2.hash).toBe(run1.hash);
    expect(run2.dataUrl).toBe(run1.dataUrl);

    // 2b. Verify dynamic window resize updates PixiJS WebGL2 canvas without frozen inline styles (Gate 4 P1-2)
    const beforeResize = await page.evaluate(() => {
      const c = document.getElementById('game-canvas') as HTMLCanvasElement;
      return { width: c.getBoundingClientRect().width, inlineW: c.style.width };
    });
    expect(beforeResize.inlineW).toBe('');
    await page.setViewportSize({ width: 1400, height: 820 });
    await page.waitForTimeout(100);
    const afterResize = await page.evaluate(() => {
      const c = document.getElementById('game-canvas') as HTMLCanvasElement;
      return { width: c.getBoundingClientRect().width, inlineW: c.style.width };
    });
    expect(afterResize.inlineW).toBe('');
    expect(afterResize.width).toBeGreaterThan(beforeResize.width + 60);

    // 3. Toggle Screen Shake accessibility setting off and confirm persistence across reload
    await page.locator('#btn-settings').click();
    await expect(page.locator('#set-screen-shake')).toHaveText('📳 開啟中');
    await page.locator('#set-screen-shake').click();
    await expect(page.locator('#set-screen-shake')).toHaveText('⬜ 已關閉');
    await page.locator('#set-close').click();

    await page.reload();
    await page.waitForFunction(() => typeof window.__GAME_DRIVER__ === 'object');
    await page.locator('#btn-title-settings').click();
    await expect(page.locator('#set-screen-shake')).toHaveText('⬜ 已關閉');
    await page.locator('#set-close').click();

    // 4. Verify explicit Canvas2D fallback query parameter works cleanly
    await openTestMode(page, '&renderer=canvas2d');
    const fallbackRenderer = await page.evaluate(() => window.__GAME_DRIVER__!.getRendererKind());
    expect(fallbackRenderer).toBe('canvas2d');
    expect(errors).toEqual([]);
  });

  test('M3.5-A E2E: Lock & Reroll UI toggles lock badge, updates surcharge label, and preserves locked candidate', async ({
    page,
  }) => {
    const errors = await openTestMode(page, '&renderer=canvas2d');
    await page.evaluate(
      ({ seed, draw1 }) => {
        const drv = window.__GAME_DRIVER__!;
        drv.startNewRun(seed, { lordId: 'architect', ascension: 0 });
        for (const coord of draw1) drv.dispatch({ type: 'PLACE_CANDIDATE', coord });
      },
      { seed: SEED, draw1: DRAW_1_COORDS },
    );

    const lockBtn = page.locator('#btn-lock-candidate');
    const rerollBtn = page.locator('#btn-reroll');
    await expect(lockBtn).toBeVisible();
    await expect(lockBtn).toContainText('鎖定此珠');
    await expect(rerollBtn).toContainText('重骰 (免費)');

    // Click lock button -> candidate gets .locked and reroll shows 1-gem surcharge (12G)
    await lockBtn.click();
    await expect(lockBtn).toContainText('解鎖此珠');
    await expect(rerollBtn).toContainText('鎖1珠重骰 (12G)');
    await expect(page.locator('.cand-btn.locked')).toHaveCount(1);

    // Execute locked reroll via button -> gold drops by 12G, locked gem stays locked
    await rerollBtn.click();
    await expect(page.locator('.cand-btn.locked')).toHaveCount(1);
    await expect(page.locator('#hud-gold')).toContainText('13');

    // Keyboard shortcut 'L' unlocks the selected candidate
    await page.keyboard.press('l');
    await expect(page.locator('.cand-btn.locked')).toHaveCount(0);
    await expect(lockBtn).toContainText('鎖定此珠');
    expect(errors).toEqual([]);
  });

  test('M3.5-B E2E: Tower Inspector shows eligible multi-color awakening, enforces gold gate, and awakens via live click on PixiJS v8', async ({
    page,
  }) => {
    const errors = await openTestMode(page);
    expect(await page.evaluate(() => window.__GAME_DRIVER__!.getRendererKind())).toBe('pixi');

    // Seed 1 starts with 25G (<60G): Draw 1 merges T2 Purple, Draw 2 sockets Yellow -> AW-YP eligible!
    await page.evaluate(
      ({ draw1, draw2 }) => {
        const drv = window.__GAME_DRIVER__!;
        drv.startNewRun(1, { lordId: 'architect', ascension: 0 });
        for (const coord of draw1) drv.dispatch({ type: 'PLACE_CANDIDATE', coord });
        drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 1 });
        const towerId = drv.getTowerIds()[0]!;
        for (const coord of draw2) drv.dispatch({ type: 'PLACE_CANDIDATE', coord });
        drv.dispatch({ type: 'CONFIRM_SOCKET_TOWER', candidateIndex: 0, targetTowerId: towerId });
        drv.dispatch({ type: 'SELECT_TOWER', towerId });
      },
      { draw1: DRAW_1_COORDS, draw2: DRAW_2_COORDS },
    );

    // At 25G (<60G), AW-YP button is visible in Inspector but disabled
    const awakenBtn = page.locator('[data-awaken-id="AW-YP"]');
    await expect(awakenBtn).toBeVisible();
    await expect(awakenBtn).toContainText('超導雷軌砲');
    await expect(awakenBtn).toBeDisabled();

    // Clear Waves 1 & 2 to earn gold (>= 60G)
    await page.evaluate(() => {
      const drv = window.__GAME_DRIVER__!;
      drv.dispatch({ type: 'START_WAVE' });
      for (let i = 0; i < 12 && drv.getPhase() === 'COMBAT'; i++) {
        drv.stepFrames(180);
      }
      // Clear Wave 2 too so gold is guaranteed >= 60G even without legacy start_gold talent
      const w2 = [
        { q: -2, r: 6 },
        { q: -1, r: 6 },
        { q: 0, r: 6 },
        { q: 1, r: 6 },
        { q: 2, r: 6 },
      ];
      for (const coord of w2) drv.dispatch({ type: 'PLACE_CANDIDATE', coord });
      drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
      drv.dispatch({ type: 'START_WAVE' });
      for (let i = 0; i < 12 && drv.getPhase() === 'COMBAT'; i++) {
        drv.stepFrames(180);
      }
      const towerId = drv.getTowerIds()[0]!;
      drv.dispatch({ type: 'SELECT_TOWER', towerId });
    });

    // Now gold >= 60G: AW-YP button becomes enabled and live click awakens the tower!
    await expect(awakenBtn).toBeEnabled();
    const goldBefore = Number((await page.locator('#hud-gold').textContent())?.replace(/[^0-9]/g, '') ?? '0');
    await awakenBtn.click();

    await expect(page.locator('.awakening-banner')).toBeVisible();
    await expect(page.locator('.awakening-banner')).toContainText('已覺醒：超導雷軌砲');
    await expect(awakenBtn).toHaveCount(0);
    const goldAfter = Number((await page.locator('#hud-gold').textContent())?.replace(/[^0-9]/g, '') ?? '0');
    expect(goldAfter).toBe(goldBefore - 60);
    expect(errors).toEqual([]);
  });

  test('M3.5-C E2E: Interactive sculpted map excavates Crystal Mine, restores Ancient Prism, and displays Vein & Prism aura badges on PixiJS v8', async ({
    page,
  }) => {
    const errors = await openTestMode(page);
    expect(await page.evaluate(() => window.__GAME_DRIVER__!.getRendererKind())).toBe('pixi');

    // Map 1: vein=[4,3] -> {q:3,r:3}, mine=[9,8] -> {q:5,r:8}, prism=[6,6] -> {q:3,r:6}.
    // Tower #0 sits on [4,3] Vein ({q:3,r:3}); Tower #1 sits on [5,5] ({q:3,r:5}), 1 hex from [6,6] Prism.
    await page.evaluate(
      ({ draw1, draw2 }) => {
        const drv = window.__GAME_DRIVER__!;
        drv.startNewRun(1, { lordId: 'architect', ascension: 0 });
        // Place candidate #0 right on the [4,3] Vein hex ({q:3, r:3})
        drv.dispatch({ type: 'PLACE_CANDIDATE', coord: { q: 3, r: 3 } });
        for (let i = 1; i < 5; i++) {
          drv.dispatch({ type: 'PLACE_CANDIDATE', coord: draw1[i]! });
        }
        drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
        // Place Tower #1 candidate #0 at {q:3, r:5} ([5,5], 1 hex from [6,6] Ancient Prism)
        drv.dispatch({ type: 'PLACE_CANDIDATE', coord: { q: 3, r: 5 } });
        for (let i = 1; i < 5; i++) {
          drv.dispatch({ type: 'PLACE_CANDIDATE', coord: draw2[i]! });
        }
        drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
        drv.dispatch({ type: 'SELECT_TOWER', towerId: drv.getTowerIds()[0]! });
      },
      { draw1: DRAW_1_COORDS, draw2: DRAW_2_COORDS },
    );

    await expect(page.locator('#panel-inspector')).toContainText('靈脈共振');

    // Clear Wave 1 (gold >= 55G) -> excavate Crystal Mine at [9,8] ({q:5, r:8}) for 45G
    const excavated = await page.evaluate(() => {
      const drv = window.__GAME_DRIVER__!;
      drv.dispatch({ type: 'START_WAVE' });
      for (let i = 0; i < 15 && drv.getPhase() === 'COMBAT'; i++) drv.stepFrames(180);
      return drv.dispatch({ type: 'EXCAVATE_MINE', coord: { q: 5, r: 8 } });
    });
    expect(excavated).toBe(true);

    // Clear Waves 2 & 3 to earn >= 75G -> restore Ancient Prism at [6,6] ({q:3, r:6})
    const prismRestored = await page.evaluate(() => {
      const drv = window.__GAME_DRIVER__!;
      const waveSpots = [
        [
          { q: -2, r: 6 },
          { q: -1, r: 6 },
          { q: 0, r: 6 },
          { q: 1, r: 6 },
          { q: 2, r: 6 },
        ],
        [
          { q: 0, r: 8 },
          { q: 1, r: 8 },
          { q: 2, r: 8 },
          { q: 3, r: 8 },
          { q: 4, r: 8 },
        ],
        [
          { q: 2, r: 4 },
          { q: 3, r: 4 },
          { q: 4, r: 4 },
          { q: 5, r: 4 },
          { q: 6, r: 4 },
        ],
      ];
      for (const spots of waveSpots) {
        if (drv.dispatch({ type: 'RESTORE_PRISM', coord: { q: 3, r: 6 } })) {
          drv.dispatch({ type: 'SELECT_TOWER', towerId: drv.getTowerIds()[1]! });
          return true;
        }
        if (drv.getPhase() === 'PLACE_5') {
          for (const c of spots) drv.dispatch({ type: 'PLACE_CANDIDATE', coord: c });
          drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
        }
        if (drv.getPhase() === 'PREP') {
          drv.dispatch({ type: 'START_WAVE' });
          for (let i = 0; i < 20 && drv.getPhase() === 'COMBAT'; i++) drv.stepFrames(180);
        }
      }
      const restored = drv.dispatch({ type: 'RESTORE_PRISM', coord: { q: 3, r: 6 } });
      drv.dispatch({ type: 'SELECT_TOWER', towerId: drv.getTowerIds()[1]! });
      return restored;
    });

    expect(prismRestored).toBe(true);
    await expect(page.locator('#panel-inspector')).toContainText('古代稜鏡光環');
    expect(errors).toEqual([]);
  });

  test('M3.9 E2E: Default 2.5D mode, V shortcut & Settings toggle persist across reload, and Canvas2D 2.5D/2D renders cleanly', async ({
    page,
  }) => {
    const errors = await openTestMode(page, '&renderer=canvas2d');
    expect(await page.evaluate(() => window.__GAME_DRIVER__!.getRendererKind())).toBe('canvas2d');

    // 1. Default viewMode is '2.5d' in Settings
    await page.locator('#btn-title-settings').click();
    await expect(page.locator('#settings-overlay')).toBeVisible();
    await expect(page.locator('#set-view-mode')).toHaveText('🧊 2.5D 立體');
    await page.locator('#set-close').click();

    // 2. Start a run, build towers + run combat in Canvas2D 2.5D mode -> capture frame
    const frame25d = await page.evaluate(
      ({ seed, draw1, draw2 }) => {
        const drv = window.__GAME_DRIVER__!;
        drv.startNewRun(seed, { lordId: 'architect', ascension: 0 });
        for (const coord of draw1) drv.dispatch({ type: 'PLACE_CANDIDATE', coord });
        drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
        for (const coord of draw2) drv.dispatch({ type: 'PLACE_CANDIDATE', coord });
        drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
        drv.dispatch({ type: 'START_WAVE' });
        drv.stepFrames(60);
        const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
        return canvas.toDataURL('image/png');
      },
      { seed: SEED, draw1: DRAW_1_COORDS, draw2: DRAW_2_COORDS },
    );
    expect(frame25d.length).toBeGreaterThan(2000);

    // 3. Press 'v' shortcut -> switches to '2d', persists to localStorage, and changes rendered frame
    await page.keyboard.press('v');
    const savedAfterV = await page.evaluate(() => {
      const raw = window.localStorage.getItem('spire_of_prisms_v1_settings');
      const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
      return {
        viewMode: raw ? (JSON.parse(raw) as { viewMode?: string }).viewMode : null,
        dataUrl: canvas.toDataURL('image/png'),
      };
    });
    expect(savedAfterV.viewMode).toBe('2d');
    expect(savedAfterV.dataUrl.length).toBeGreaterThan(2000);
    expect(savedAfterV.dataUrl).not.toBe(frame25d);

    // 4. Reload -> '2d' persists across reload
    await page.reload();
    await page.waitForFunction(() => typeof window.__GAME_DRIVER__ === 'object');
    await page.locator('#btn-title-settings').click();
    await expect(page.locator('#set-view-mode')).toHaveText('🗺️ 2D 平面');

    // 5. Click #set-view-mode -> switches back to '2.5d' and persists
    await page.locator('#set-view-mode').click();
    await expect(page.locator('#set-view-mode')).toHaveText('🧊 2.5D 立體');
    await page.locator('#set-close').click();

    const savedAfterToggle = await page.evaluate(() => {
      const raw = window.localStorage.getItem('spire_of_prisms_v1_settings');
      return raw ? (JSON.parse(raw) as { viewMode?: string }).viewMode : null;
    });
    expect(savedAfterToggle).toBe('2.5d');
    expect(errors).toEqual([]);
  });

  test('M3.10 E2E: High-ground plateau tower shows ⛰ 高地優勢 in inspector and renders cleanly in 2.5D PixiJS & Canvas2D', async ({
    page,
  }) => {
    const errors = await openTestMode(page);
    expect(await page.evaluate(() => window.__GAME_DRIVER__!.getRendererKind())).toBe('pixi');

    // Place candidate #0 on Map 1 plateau [8,5] (axial q:6, r:5) and build a tower on it
    await page.evaluate(
      ({ seed, draw1 }) => {
        const drv = window.__GAME_DRIVER__!;
        drv.startNewRun(seed, { lordId: 'architect', ascension: 0 });
        const okPl = drv.dispatch({ type: 'PLACE_CANDIDATE', coord: { q: 6, r: 5 } });
        if (!okPl) throw new Error('Failed to place candidate on plateau (6,5)');
        for (let i = 1; i < 5; i++) {
          drv.dispatch({ type: 'PLACE_CANDIDATE', coord: draw1[i]! });
        }
        drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
        const ids = drv.getTowerIds();
        if (ids.length === 0) throw new Error('Expected plateau tower to be built');
        drv.dispatch({ type: 'SELECT_TOWER', towerId: ids[0]! });
      },
      { seed: SEED, draw1: DRAW_1_COORDS },
    );

    await expect(page.locator('#panel-inspector')).toContainText('高地優勢');
    await expect(page.locator('#panel-inspector')).toContainText('+1射程');
    expect(errors).toEqual([]);
  });

  test('M3.11 E2E: Victory modal transitions to Endless Mode (W11+), updates HUD/Defeat summary, and persists highestEndlessWave pill on Title Screen', async ({
    page,
  }) => {
    const errors = await openTestMode(page);
    expect(await page.evaluate(() => window.__GAME_DRIVER__!.getRendererKind())).toBe('pixi');

    // Fresh Title Screen must NOT show endless pill (zero golden diff)
    await expect(page.locator('#title-endless-pill')).toHaveCount(0);

    // Start run, build a tower, then trigger campaign VICTORY
    await page.evaluate(
      ({ seed, draw1 }) => {
        const drv = window.__GAME_DRIVER__!;
        drv.startNewRun(seed, { lordId: 'architect', ascension: 0 });
        for (const coord of draw1) drv.dispatch({ type: 'PLACE_CANDIDATE', coord });
        drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
        drv.triggerVictoryForTest();
      },
      { seed: SEED, draw1: DRAW_1_COORDS },
    );

    // Victory modal shows the Endless Mode entry button
    const enterEndlessBtn = page.locator('#btn-enter-endless');
    await expect(enterEndlessBtn).toBeVisible();
    await expect(enterEndlessBtn).toContainText('無盡模式');

    // Click to enter Endless Mode -> HUD shows ♾️ 無盡 W16 (Stage 1 has 15 waves) and tower is preserved
    await enterEndlessBtn.click();
    await expect(page.locator('#hud-wave')).toContainText('♾️ 無盡 W16');
    const afterEnter = await page.evaluate(() => ({
      isEndless: window.__GAME_DRIVER__!.isEndless(),
      wave: window.__GAME_DRIVER__!.getWave(),
      towers: window.__GAME_DRIVER__!.getTowerIds().length,
    }));
    expect(afterEnter.isEndless).toBe(true);
    expect(afterEnter.wave).toBe(16);
    expect(afterEnter.towers).toBe(1);

    // Play through W16 PLACE_5 -> PREP -> COMBAT (verifying action-panel renders Endless wave def without crashing)
    await page.evaluate(
      ({ draw2 }) => {
        const drv = window.__GAME_DRIVER__!;
        for (const coord of draw2) drv.dispatch({ type: 'PLACE_CANDIDATE', coord });
        drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
      },
      { draw2: DRAW_2_COORDS },
    );
    const startWaveBtn = page.locator('#btn-start-wave');
    await expect(startWaveBtn).toBeVisible();
    await expect(page.locator('#panel-action')).toContainText('♾️ 無盡 W16');
    await startWaveBtn.click();
    await expect(page.locator('#panel-action')).toContainText('戰鬥中 · ♾️ 無盡 W16');
    await page.evaluate(() => window.__GAME_DRIVER__!.stepFrames(30));

    // Verify active run was saved upon entering Endless, advance saved wave to W17, reload and trigger DEFEAT
    await page.evaluate(() => {
      const raw = window.localStorage.getItem('spire_of_prisms_v1_active_run');
      if (!raw) throw new Error('Expected active run to be saved upon entering Endless');
      const parsed = JSON.parse(raw) as { state: { wave: number } };
      parsed.state.wave = 17;
      window.localStorage.setItem('spire_of_prisms_v1_active_run', JSON.stringify(parsed));
      window.__GAME_DRIVER__!.continueSavedRun();
      window.__GAME_DRIVER__!.triggerDefeatForTest();
    });

    await expect(page.locator('#modal-overlay')).toContainText('無盡挑戰止步');
    await expect(page.locator('#modal-overlay')).toContainText('W16');

    // Return to Title Screen -> #title-endless-pill appears with W16 record, and dead run save is cleared (#btn-title-continue hidden)
    await page.locator('#btn-back-title').click();
    await expect(page.locator('#title-endless-pill')).toBeVisible();
    await expect(page.locator('#title-endless-pill')).toContainText('W16');
    await expect(page.locator('#btn-title-continue')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('M3.15 E2E: Support Gem 2.0 free 0G unequip/re-equip via gemBag and Awakening lock badge in Inspector', async ({
    page,
  }) => {
    const errors = await openTestMode(page, '&renderer=canvas2d');

    // Start run, build a tower, socket a gem into it, and select it
    await page.evaluate(
      ({ seed, draw1, draw2 }) => {
        const drv = window.__GAME_DRIVER__!;
        drv.startNewRun(seed, { lordId: 'architect', ascension: 0 });
        for (const coord of draw1) drv.dispatch({ type: 'PLACE_CANDIDATE', coord });
        drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
        const tid = drv.getTowerIds()[0]!;
        for (const coord of draw2) drv.dispatch({ type: 'PLACE_CANDIDATE', coord });
        drv.dispatch({ type: 'CONFIRM_SOCKET_TOWER', candidateIndex: 0, targetTowerId: tid });
        drv.dispatch({ type: 'SELECT_TOWER', towerId: tid });
      },
      { seed: SEED, draw1: DRAW_1_COORDS, draw2: DRAW_2_COORDS },
    );

    // 1. Inspector shows free unequip button and NO legacy "效率" text
    await expect(page.locator('#panel-inspector')).not.toContainText('效率');
    const unequipBtn = page.locator('#panel-inspector [data-unequip-socket="0"]');
    await expect(unequipBtn).toBeVisible();
    await expect(page.locator('#panel-inventory')).toContainText('💎 輔助寶石背包 (0)');

    // 2. Click free unequip -> moves gem into gemBag (1) and shows quick-equip button
    await unequipBtn.click();
    await expect(page.locator('#panel-inventory')).toContainText('💎 輔助寶石背包 (1)');
    const quickEquipBtn = page.locator('#panel-inspector [data-equip-bag="0"]');
    await expect(quickEquipBtn).toBeVisible();

    // 3. Click quick-equip -> re-sockets back onto tower, gemBag returns to (0)
    await quickEquipBtn.click();
    await expect(page.locator('#panel-inventory')).toContainText('💎 輔助寶石背包 (0)');
    await expect(page.locator('#panel-inspector [data-unequip-socket="0"]')).toBeVisible();

    // 4. M3.18/M3.20: Open Awakening Recipe Codex from top HUD and verify all 16 recipes + Plan A thresholds render
    await page.locator('#btn-awakening-recipes').click();
    await expect(page.locator('#settings-overlay')).toBeVisible();
    await expect(page.locator('#settings-content')).toContainText('煉晶覺醒合成表（全部 16 組）');
    await expect(page.locator('#settings-content .recipe-card')).toHaveCount(16);
    await expect(page.locator('#settings-content')).toContainText('輔助 ≥ T2');
    await expect(page.locator('#settings-content')).toContainText('輔助 ≥ T3');
    await page.locator('#recipes-close').click();
    await expect(page.locator('#settings-overlay')).toBeHidden();

    // 5. M3.19: Extract unawakened T1-T3 tower (15G) -> base gem + socketed gem both enter gemBag (2)
    const extractBtn = page.locator('#btn-extract-tower');
    await expect(extractBtn).toBeVisible();
    await expect(extractBtn).toBeEnabled();
    await extractBtn.click();
    await expect(page.locator('#panel-inventory')).toContainText('💎 輔助寶石背包 (2)');
    expect(errors).toEqual([]);
  });

  test('M3.16 E2E: Pure-wave HUD preview and PixiJS v8 rendering of 6 new enemy archetypes, AEGIS shield bar & PHASER Blinker', async ({
    page,
  }) => {
    const errors = await openTestMode(page, '');
    await page.evaluate(
      ({ seed, draw1, draw2 }) => {
        const drv = window.__GAME_DRIVER__!;
        drv.startNewRun(seed, { lordId: 'architect', ascension: 0 });
        for (const coord of draw1) drv.dispatch({ type: 'PLACE_CANDIDATE', coord });
        drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
        for (const coord of draw2) drv.dispatch({ type: 'PLACE_CANDIDATE', coord });
        drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
      },
      { seed: SEED, draw1: DRAW_1_COORDS, draw2: DRAW_2_COORDS },
    );

    // 1. Wave 1 pure-wave preview is shown cleanly in the HUD
    await expect(page.locator('#panel-waves')).toContainText('純波：礦道步兵');

    // 2. Start combat, inject all 6 new archetypes + PHASER Blinker into spawnQueue via saved run, step 90 frames in PixiJS v8
    const renderCheck = await page.evaluate(() => {
      const drv = window.__GAME_DRIVER__!;
      drv.dispatch({ type: 'START_WAVE' });
      const raw = window.localStorage.getItem('spire_of_prisms_v1_active_run');
      if (!raw) throw new Error('Expected active run save');
      const parsed = JSON.parse(raw) as {
        state: {
          spawnQueue: Array<{ time: number; archetype: string; hp: number }>;
          waveElapsed: number;
          phase: string;
        };
      };
      parsed.state.phase = 'COMBAT';
      parsed.state.waveElapsed = 0;
      parsed.state.spawnQueue = [
        { time: 0.05, archetype: 'AEGIS', hp: 1200 },
        { time: 0.1, archetype: 'BERSERKER', hp: 1200 },
        { time: 0.15, archetype: 'REGEN', hp: 1200 },
        { time: 0.2, archetype: 'HEALER', hp: 1200 },
        { time: 0.25, archetype: 'UNSTOPPABLE', hp: 1600 },
        { time: 0.3, archetype: 'JAMMER', hp: 1200 },
        { time: 0.35, archetype: 'PHASER', hp: 1200 },
      ];
      window.localStorage.setItem('spire_of_prisms_v1_active_run', JSON.stringify(parsed));
      drv.continueSavedRun();
      // Step 2.5s (150 frames) so AEGIS activates its shield dome & bar, and all 7 enemies are rendered on PixiJS v8
      const hash = drv.stepFrames(150);
      const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
      return {
        renderer: drv.getRendererKind(),
        hash,
        dataUrlLen: canvas.toDataURL('image/png').length,
      };
    });

    expect(renderCheck.renderer).toBe('pixi');
    expect(renderCheck.hash).toMatch(/^[0-9a-f]{16}$/);
    expect(renderCheck.dataUrlLen).toBeGreaterThan(2000);
    expect(errors).toEqual([]);
  });
});

