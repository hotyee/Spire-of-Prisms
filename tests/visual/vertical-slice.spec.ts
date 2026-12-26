import { expect, test, type Page } from '@playwright/test';

const SEED = 42;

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

test.describe('L5 Visual Regression & Vertical Slice E2E (Spire 2.0)', () => {
  test('01-title-screen renders cleanly with zero console errors', async ({ page }) => {
    const errors = await openTestMode(page);
    expect(await page.evaluate(() => window.__GAME_DRIVER__!.getRendererKind())).toBe('pixi');
    await expect(page.locator('#title-screen')).toBeVisible();
    await expect(page.locator('#btn-title-spire')).toBeVisible();
    if (CHECK_SNAPSHOTS) await expect(page).toHaveScreenshot('01-title-screen.png');
    expect(errors).toEqual([]);
  });

  test('02-place5-candidates shows 5 candidate gems, path preview, and build choices', async ({
    page,
  }) => {
    const errors = await openTestMode(page);
    expect(await page.evaluate(() => window.__GAME_DRIVER__!.getRendererKind())).toBe('pixi');
    await page.evaluate((seed) => {
      const drv = window.__GAME_DRIVER__!;
      drv.startSpireCombat(seed, { lordId: 'architect', ascension: 0 });
      for (const coord of drv.getOpenBuildHexes(5)) {
        const ok = drv.dispatch({ type: 'PLACE_CANDIDATE', coord });
        if (!ok) throw new Error(`Failed to place candidate at ${coord.q},${coord.r}`);
      }
    }, SEED);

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
    const hash = await page.evaluate((seed) => {
      const drv = window.__GAME_DRIVER__!;
      drv.startSpireCombat(seed, { lordId: 'architect', ascension: 0 });
      for (let i = 0; i < 5; i++) drv.dispatch({ type: 'PLACE_CANDIDATE', coord: drv.getOpenBuildHexes(1)[0]! });
      drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
      for (let i = 0; i < 5; i++) drv.dispatch({ type: 'PLACE_CANDIDATE', coord: drv.getOpenBuildHexes(1)[0]! });
      drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
      const started = drv.dispatch({ type: 'START_WAVE' });
      if (!started) throw new Error('Failed to start wave 1');
      return drv.stepFrames(120);
    }, SEED);

    expect(hash).toMatch(/^[0-9a-f]{16}$/);
    if (CHECK_SNAPSHOTS) await expect(page).toHaveScreenshot('03-combat-tick-120.png');
    expect(errors).toEqual([]);
  });

  test('04-tower-inspector renders selected tower range preview and inspector card', async ({
    page,
  }) => {
    const errors = await openTestMode(page);
    expect(await page.evaluate(() => window.__GAME_DRIVER__!.getRendererKind())).toBe('pixi');
    await page.evaluate((seed) => {
      const drv = window.__GAME_DRIVER__!;
      drv.startSpireCombat(seed, { lordId: 'architect', ascension: 0 });
      for (let i = 0; i < 5; i++) drv.dispatch({ type: 'PLACE_CANDIDATE', coord: drv.getOpenBuildHexes(1)[0]! });
      drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
      const ids = drv.getTowerIds();
      if (ids.length === 0) throw new Error('Expected tower to be built');
      drv.dispatch({ type: 'SELECT_TOWER', towerId: ids[0]! });
    }, SEED);

    await expect(page.locator('#panel-inspector .inspector-stat-bar')).toBeVisible();
    if (CHECK_SNAPSHOTS) await expect(page).toHaveScreenshot('04-tower-inspector.png');
    expect(errors).toEqual([]);
  });

  test('E2E Auto-Save survives page.reload() bit-exact, settings persist, and corrupt save auto-heals', async ({
    page,
  }) => {
    const errors = await openTestMode(page, '&renderer=canvas2d');

    // 1. Start a Spire combat run, build a tower (triggers auto-save), capture exact state hash
    const hashBeforeReload = await page.evaluate(() => {
      const drv = window.__GAME_DRIVER__!;
      drv.startSpireCombat(99);
      for (let i = 0; i < 5; i++) drv.dispatch({ type: 'PLACE_CANDIDATE', coord: drv.getOpenBuildHexes(1)[0]! });
      drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
      return drv.getStateHash();
    });

    // 2. Open Settings modal, toggle mute, close Settings
    await page.locator('#btn-settings').click();
    await expect(page.locator('#settings-overlay')).toBeVisible();
    await page.locator('#set-muted').click();
    await page.locator('#set-close').click();
    await expect(page.locator('#settings-overlay')).toBeHidden();
    await expect(page.locator('#btn-mute')).toHaveAttribute('aria-label', '已靜音');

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
    await expect(page.locator('#btn-mute')).toHaveAttribute('aria-label', '已靜音');

    // 5. Inject corrupted active_run save -> reload -> must auto-heal cleanly without crashing
    await page.evaluate(() => {
      window.localStorage.setItem('spire_of_prisms_v1_active_run', '{"version":1,"state":{"mapIndex":0}}');
    });
    await page.reload();
    await page.waitForFunction(() => typeof window.__GAME_DRIVER__ === 'object');
    await expect(page.locator('#title-screen')).toBeVisible();
    await expect(page.locator('#title-notice')).toBeVisible();
    await expect(page.locator('#btn-title-continue')).toHaveCount(0);
    await expect(page.locator('#btn-title-spire')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Gate 4 regressions: volume slider preserves DOM & speed, pause syncs on restart/continue, and normal mode randomizes seed', async ({
    page,
    browser,
  }) => {
    const errors = await openTestMode(page, '&renderer=canvas2d');

    // Start a run via driver and bump runtime speed to 4x
    await page.evaluate(() => {
      const drv = window.__GAME_DRIVER__!;
      drv.startSpireCombat(123);
      for (let i = 0; i < 5; i++) drv.dispatch({ type: 'PLACE_CANDIDATE', coord: drv.getOpenBuildHexes(1)[0]! });
      drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
    });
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
    await expect(page.locator('#btn-pause')).toHaveAttribute('aria-label', '繼續');
    await expect(page.locator('#btn-pause')).toHaveClass(/btn-active/);

    await page.locator('#btn-restart').click();
    await expect(page.locator('#btn-pause')).toHaveAttribute('aria-label', '暫停');
    await expect(page.locator('#btn-pause')).not.toHaveClass(/btn-active/);
    await expect(page.locator('#spire-map-overlay')).toBeVisible();
    await page.locator('#btn-spire-peek-board').click();
    await expect(page.locator('#spire-map-overlay')).toBeHidden();

    // Build one tower so auto-save exists for Continue flow
    await page.evaluate(() => {
      const drv = window.__GAME_DRIVER__!;
      drv.startSpireCombat(1, { lordId: 'architect', ascension: 0 });
      for (let i = 0; i < 5; i++) drv.dispatch({ type: 'PLACE_CANDIDATE', coord: drv.getOpenBuildHexes(1)[0]! });
      drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
    });
    await page.locator('#btn-pause').click();
    await expect(page.locator('#btn-pause')).toHaveAttribute('aria-label', '繼續');
    await page.locator('#btn-menu').click();
    await expect(page.locator('#title-screen')).toBeVisible();
    await page.locator('#btn-title-continue').click();
    await expect(page.locator('#title-screen')).toBeHidden();
    await expect(page.locator('#btn-pause')).toHaveAttribute('aria-label', '暫停');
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
      await expect(freshPage.locator('#btn-title-spire')).toBeVisible();
      await freshPage.locator('#btn-title-spire').click();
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

  test('Spire M4.1 E2E: Spire-only Title Screen (4 Schools + A0-A10, no legacy stages), Spire DAG launch & corrupt meta auto-heal', async ({
    page,
  }) => {
    const errors = await openTestMode(page, '&renderer=canvas2d');

    // 1. Legacy 12-stage campaign selectors & classic button are completely removed
    await expect(page.locator('#stage-selector')).toHaveCount(0);
    await expect(page.locator('#stage-selector-ch2')).toHaveCount(0);
    await expect(page.locator('#btn-title-new')).toHaveCount(0);
    await expect(page.locator('#title-stars-pill')).toHaveCount(0);

    // 2. Spire 6 Schools & Ascension 0..10 live inside the dedicated School Select overlay
    await page.locator('#btn-open-lord-select').click();
    await expect(page.locator('[data-lord-id]')).toHaveCount(6);
    await expect(page.locator('[data-asc]')).toHaveCount(11);
    await page.locator('[data-lord-id="geometer"]').click();
    await page.locator('[data-asc="5"]').click();
    await expect(page.locator('#title-asc-pill')).toContainText('A5');

    // 3. Reload -> selected Lord & Ascension persist
    await page.reload();
    await page.waitForFunction(() => typeof window.__GAME_DRIVER__ === 'object');
    await expect(page.locator('#title-asc-pill')).toContainText('A5');
    await page.locator('#btn-open-lord-select').click();
    await expect(page.locator('[data-lord-id="geometer"]')).toHaveClass(/selected/);

    // 4. Launch Spire run -> enters SPIRE_MAP with chosen lord/ascension, then select floor 0 node into PLACE_5
    await page.locator('#btn-confirm-lord-start').click();
    await expect(page.locator('#title-screen')).toBeHidden();
    await expect(page.locator('#spire-map-overlay')).toBeVisible();
    const runCfg = await page.evaluate(() => {
      const raw = window.localStorage.getItem('spire_of_prisms_v1_active_run');
      if (!raw) return null;
      return (JSON.parse(raw) as { state?: { runConfig?: { lordId: string; ascension: number } } }).state?.runConfig ?? null;
    });
    expect(runCfg?.lordId).toBe('geometer');
    expect(runCfg?.ascension).toBe(5);
    await page.locator('[data-spire-node]:not([disabled])').first().click();
    await expect(page.locator('#spire-map-overlay')).toBeHidden();

    // 5. Corrupt meta_progression -> reload -> auto-heals cleanly without crashing
    await page.evaluate(() => {
      window.localStorage.setItem('spire_of_prisms_v1_meta_progression', '{"version":2,"stardust":-5}');
    });
    await page.reload();
    await page.waitForFunction(() => typeof window.__GAME_DRIVER__ === 'object');
    await expect(page.locator('#title-notice')).toBeVisible();
    await expect(page.locator('#title-asc-pill')).toContainText('A0');
    expect(errors).toEqual([]);
  });

  test('M3-B E2E: PixiJS v8 WebGL2 renders deterministic combat, enforces zero testMode shake, persists Screen Shake toggle & supports Canvas2D switch', async ({
    page,
  }) => {
    const errors = await openTestMode(page, '');
    const initialRenderer = await page.evaluate(() => window.__GAME_DRIVER__!.getRendererKind());
    expect(initialRenderer).toBe('pixi');

    const run1 = await page.evaluate((seed) => {
      const drv = window.__GAME_DRIVER__!;
      drv.startSpireCombat(seed, { lordId: 'architect', ascension: 0 });
      for (let i = 0; i < 5; i++) drv.dispatch({ type: 'PLACE_CANDIDATE', coord: drv.getOpenBuildHexes(1)[0]! });
      drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
      for (let i = 0; i < 5; i++) drv.dispatch({ type: 'PLACE_CANDIDATE', coord: drv.getOpenBuildHexes(1)[0]! });
      drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
      drv.dispatch({ type: 'START_WAVE' });
      const hash = drv.stepFrames(120);
      const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
      return {
        hash,
        shake: drv.getLastShakeOffset(),
        dataUrl: canvas.toDataURL('image/png'),
      };
    }, SEED);

    expect(run1.hash).toMatch(/^[0-9a-f]{16}$/);
    expect(run1.shake).toEqual({ x: 0, y: 0 });
    expect(run1.dataUrl.length).toBeGreaterThan(2000);

    // Repeat exact same deterministic run -> identical state hash & identical WebGL2 canvas frame
    const run2 = await page.evaluate((seed) => {
      const drv = window.__GAME_DRIVER__!;
      drv.resetRun(seed, { lordId: 'architect', ascension: 0 });
      for (let i = 0; i < 5; i++) drv.dispatch({ type: 'PLACE_CANDIDATE', coord: drv.getOpenBuildHexes(1)[0]! });
      drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
      for (let i = 0; i < 5; i++) drv.dispatch({ type: 'PLACE_CANDIDATE', coord: drv.getOpenBuildHexes(1)[0]! });
      drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
      drv.dispatch({ type: 'START_WAVE' });
      const hash = drv.stepFrames(120);
      const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
      return {
        hash,
        dataUrl: canvas.toDataURL('image/png'),
      };
    }, SEED);
    expect(run2.hash).toBe(run1.hash);
    expect(run2.dataUrl).toBe(run1.dataUrl);

    // Verify dynamic window resize updates PixiJS WebGL2 canvas without frozen inline styles
    const beforeResize = await page.evaluate(() => {
      const c = document.getElementById('game-canvas') as HTMLCanvasElement;
      return { width: c.getBoundingClientRect().width, inlineW: c.style.width };
    });
    expect(beforeResize.inlineW).toBe('');
    await page.setViewportSize({ width: 1400, height: 820 });
    await expect
      .poll(async () => {
        const after = await page.evaluate(() => {
          const c = document.getElementById('game-canvas') as HTMLCanvasElement;
          return { width: c.getBoundingClientRect().width, inlineW: c.style.width };
        });
        return after.inlineW === '' && after.width > beforeResize.width + 60;
      })
      .toBe(true);

    // Toggle Screen Shake accessibility setting off and confirm persistence across reload
    await page.locator('#btn-settings').click();
    await expect(page.locator('#set-screen-shake')).toContainText('開');
    await page.locator('#set-screen-shake').click();
    await expect(page.locator('#set-screen-shake')).toContainText('關');
    await page.locator('#set-close').click();

    await page.reload();
    await page.waitForFunction(() => typeof window.__GAME_DRIVER__ === 'object');
    await page.locator('#btn-title-settings').click();
    await expect(page.locator('#set-screen-shake')).toContainText('關');
    await page.locator('#set-close').click();

    // Verify explicit Canvas2D fallback query parameter works cleanly
    await openTestMode(page, '&renderer=canvas2d');
    const fallbackRenderer = await page.evaluate(() => window.__GAME_DRIVER__!.getRendererKind());
    expect(fallbackRenderer).toBe('canvas2d');
    expect(errors).toEqual([]);
  });

  test('M3.5-A E2E: Lock & Reroll UI toggles lock badge, updates surcharge label, and preserves locked candidate', async ({
    page,
  }) => {
    const errors = await openTestMode(page, '&renderer=canvas2d');
    await page.evaluate((seed) => {
      const drv = window.__GAME_DRIVER__!;
      drv.startSpireCombat(seed, { lordId: 'architect', ascension: 0 });
      for (let i = 0; i < 5; i++) drv.dispatch({ type: 'PLACE_CANDIDATE', coord: drv.getOpenBuildHexes(1)[0]! });
    }, SEED);

    const lockBtn = page.locator('#btn-lock-candidate');
    const rerollBtn = page.locator('#btn-reroll');
    await expect(lockBtn).toBeVisible();
    await expect(lockBtn).toContainText('鎖定');
    await expect(rerollBtn).toContainText('0G');

    // Click lock button -> candidate gets .locked and reroll shows 1-gem surcharge (12G)
    await lockBtn.click();
    await expect(lockBtn).toContainText('解鎖');
    await expect(rerollBtn).toContainText('1 · 12G');
    await expect(page.locator('.cand-btn.locked')).toHaveCount(1);

    // Execute locked reroll via button -> gold drops from 35G by 12G to 23G, locked gem stays locked
    await rerollBtn.click();
    await expect(page.locator('.cand-btn.locked')).toHaveCount(1);
    await expect(page.locator('#hud-gold')).toContainText('23');

    // Keyboard shortcut 'L' unlocks the selected candidate
    await page.keyboard.press('l');
    await expect(page.locator('.cand-btn.locked')).toHaveCount(0);
    await expect(lockBtn).toContainText('鎖定');
    expect(errors).toEqual([]);
  });

  test('Spire 2.0 Terraform E2E: terrain hand renders cleanly and fused terrain renders on PixiJS v8 without errors', async ({
    page,
  }) => {
    const errors = await openTestMode(page);
    expect(await page.evaluate(() => window.__GAME_DRIVER__!.getRendererKind())).toBe('pixi');

    const renderCheck = await page.evaluate((seed) => {
      const drv = window.__GAME_DRIVER__!;
      drv.startSpireCombat(seed, { lordId: 'architect', ascension: 0 });
      const spots = drv.getOpenBuildHexes(3);
      for (const c of spots) drv.dispatch({ type: 'PLACE_CANDIDATE', coord: c });

      // Inject spatial slates into active run save and reload via continueSavedRun
      const raw = window.localStorage.getItem('spire_of_prisms_v1_active_run');
      if (!raw) throw new Error('Expected active run save');
      const parsed = JSON.parse(raw) as {
        state: {
          slates?: Record<string, string>;
        };
      };
      const k0 = `${spots[0]!.q},${spots[0]!.r}`;
      const k1 = `${spots[1]!.q},${spots[1]!.r}`;
      parsed.state.slates = { ...(parsed.state.slates ?? {}), [k0]: 'slate_repulse', [k1]: 'slate_vortex' };
      window.localStorage.setItem('spire_of_prisms_v1_active_run', JSON.stringify(parsed));
      drv.continueSavedRun();
      const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
      return {
        renderer: drv.getRendererKind(),
        dataUrlLen: canvas.toDataURL('image/png').length,
      };
    }, SEED);

    expect(renderCheck.renderer).toBe('pixi');
    expect(renderCheck.dataUrlLen).toBeGreaterThan(2000);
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
    await expect(page.locator('#set-view-mode')).toContainText('2.5D');
    await page.locator('#set-close').click();

    // 2. Start a Spire run, build towers + run combat in Canvas2D 2.5D mode -> capture frame
    const frame25d = await page.evaluate((seed) => {
      const drv = window.__GAME_DRIVER__!;
      drv.startSpireCombat(seed, { lordId: 'architect', ascension: 0 });
      for (let i = 0; i < 5; i++) drv.dispatch({ type: 'PLACE_CANDIDATE', coord: drv.getOpenBuildHexes(1)[0]! });
      drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
      for (let i = 0; i < 5; i++) drv.dispatch({ type: 'PLACE_CANDIDATE', coord: drv.getOpenBuildHexes(1)[0]! });
      drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
      drv.dispatch({ type: 'START_WAVE' });
      drv.stepFrames(60);
      const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
      return canvas.toDataURL('image/png');
    }, SEED);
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
    await expect(page.locator('#set-view-mode')).toContainText('2D');

    // 5. Click #set-view-mode -> switches back to '2.5d' and persists
    await page.locator('#set-view-mode').click();
    await expect(page.locator('#set-view-mode')).toContainText('2.5D');
    await page.locator('#set-close').click();

    const savedAfterToggle = await page.evaluate(() => {
      const raw = window.localStorage.getItem('spire_of_prisms_v1_settings');
      return raw ? (JSON.parse(raw) as { viewMode?: string }).viewMode : null;
    });
    expect(savedAfterToggle).toBe('2.5d');
    expect(errors).toEqual([]);
  });

  test('M3.10 E2E: High-ground plateau tower shows 高地優勢 in inspector and renders cleanly in 2.5D PixiJS', async ({
    page,
  }) => {
    const errors = await openTestMode(page);
    expect(await page.evaluate(() => window.__GAME_DRIVER__!.getRendererKind())).toBe('pixi');

    await page.evaluate((seed) => {
      const drv = window.__GAME_DRIVER__!;
      drv.startSpireCombat(seed, { lordId: 'architect', ascension: 0 });
      const spots = drv.getOpenBuildHexes(5);
      for (const coord of spots) drv.dispatch({ type: 'PLACE_CANDIDATE', coord });
      drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
      const tid = drv.getTowerIds()[0]!;
      const raw = window.localStorage.getItem('spire_of_prisms_v1_active_run');
      if (!raw) throw new Error('Expected active run save');
      const parsed = JSON.parse(raw) as {
        state: {
          tiles: Record<string, string>;
          elevation?: Record<string, number>;
          towers: Array<{ id: number; coord: { q: number; r: number } }>;
        };
      };
      const tower = parsed.state.towers.find((t) => t.id === tid);
      if (!tower) throw new Error('Expected built tower in save');
      const tKey = `${tower.coord.q},${tower.coord.r}`;
      parsed.state.elevation = { ...(parsed.state.elevation ?? {}), [tKey]: 1 };
      window.localStorage.setItem('spire_of_prisms_v1_active_run', JSON.stringify(parsed));
      drv.continueSavedRun();
      drv.dispatch({ type: 'SELECT_TOWER', towerId: tid });
    }, SEED);

    await expect(page.locator('#panel-inspector [title*="高地"]')).toBeVisible();
    await expect(page.locator('#panel-inspector [title*="高地"]')).toContainText('+1');
    expect(errors).toEqual([]);
  });

  test('Spire 2.0 Victory & Defeat E2E: Victory modal displays Spire summary and Defeat clears active save', async ({
    page,
  }) => {
    const errors = await openTestMode(page);
    expect(await page.evaluate(() => window.__GAME_DRIVER__!.getRendererKind())).toBe('pixi');

    // Start Spire run, build a tower, then trigger Spire VICTORY
    await page.evaluate((seed) => {
      const drv = window.__GAME_DRIVER__!;
      drv.startSpireCombat(seed, { lordId: 'architect', ascension: 0 });
      for (let i = 0; i < 5; i++) drv.dispatch({ type: 'PLACE_CANDIDATE', coord: drv.getOpenBuildHexes(1)[0]! });
      drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
      drv.triggerVictoryForTest();
    }, SEED);

    await expect(page.locator('#modal-overlay')).toContainText('登頂');
    await expect(page.locator('#btn-enter-endless')).toBeVisible();
    await expect(page.locator('#btn-enter-endless')).toContainText('無盡挑戰');
    await page.locator('#btn-back-title').click();
    await expect(page.locator('#title-screen')).toBeVisible();
    await expect(page.locator('#btn-title-continue')).toHaveCount(0);

    // Start another Spire run, trigger DEFEAT -> dead run save must be cleared
    await page.evaluate((seed) => {
      const drv = window.__GAME_DRIVER__!;
      drv.startSpireCombat(seed, { lordId: 'architect', ascension: 0 });
      drv.triggerDefeatForTest();
    }, SEED);
    await expect(page.locator('#modal-overlay')).toContainText('失守');
    await page.locator('#btn-back-title').click();
    await expect(page.locator('#title-screen')).toBeVisible();
    await expect(page.locator('#btn-title-continue')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('M3.15 E2E: Support Gem 2.0 free 0G unequip/re-equip via gemBag, Awakening Codex & Extract', async ({
    page,
  }) => {
    const errors = await openTestMode(page, '&renderer=canvas2d');

    await page.evaluate((seed) => {
      const drv = window.__GAME_DRIVER__!;
      drv.startSpireCombat(seed, { lordId: 'architect', ascension: 0 });
      for (let i = 0; i < 5; i++) drv.dispatch({ type: 'PLACE_CANDIDATE', coord: drv.getOpenBuildHexes(1)[0]! });
      drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
      const tid = drv.getTowerIds()[0]!;
      drv.setTowerTierForTest(tid, 3);
      for (let i = 0; i < 5; i++) drv.dispatch({ type: 'PLACE_CANDIDATE', coord: drv.getOpenBuildHexes(1)[0]! });
      drv.dispatch({ type: 'CONFIRM_SOCKET_TOWER', candidateIndex: 0, targetTowerId: tid });
      drv.dispatch({ type: 'SELECT_TOWER', towerId: tid });
    }, SEED);

    // 1. Inspector shows free unequip button and NO legacy "效率" text
    await expect(page.locator('#panel-inspector')).not.toContainText('效率');
    const unequipBtn = page.locator('#panel-inspector [data-unequip-socket="0"]');
    await expect(unequipBtn).toBeVisible();
    await expect(page.locator('#panel-inventory [data-bag-equip]')).toHaveCount(0);

    // 2. Click free unequip -> moves gem into gemBag (1) and shows quick-equip button
    await unequipBtn.click();
    await expect(page.locator('#panel-inventory [data-bag-equip]')).toHaveCount(1);
    const quickEquipBtn = page.locator('#panel-inspector [data-equip-bag="0"]');
    await expect(quickEquipBtn).toBeVisible();

    // 3. Click quick-equip -> re-sockets back onto tower, gemBag returns to (0)
    await quickEquipBtn.click();
    await expect(page.locator('#panel-inventory [data-bag-equip]')).toHaveCount(0);
    await expect(page.locator('#panel-inspector [data-unequip-socket="0"]')).toBeVisible();

    // 4. Open Refraction Recipe Codex from top HUD and verify all 4 Spire 2.0 recipes render
    await page.locator('#btn-awakening-recipes').click();
    await expect(page.locator('#settings-overlay')).toBeVisible();
    await expect(page.locator('#settings-content')).toContainText('配方');
    await expect(page.locator('#settings-content .recipe-card')).toHaveCount(4);
    await page.locator('#recipes-close').click();
    await expect(page.locator('#settings-overlay')).toBeHidden();

    // 5. Extract unawakened T1-T3 tower (15G) -> base gem + socketed gem both enter gemBag (2)
    const extractBtn = page.locator('#btn-extract-tower');
    await expect(extractBtn).toBeVisible();
    await expect(extractBtn).toBeEnabled();
    await extractBtn.click();
    await expect(page.locator('#panel-inventory [data-bag-equip]')).toHaveCount(2);
    expect(errors).toEqual([]);
  });

  test('M3.16 E2E: Wave HUD preview and PixiJS v8 rendering of 6 new enemy archetypes, AEGIS shield bar & PHASER Blinker', async ({
    page,
  }) => {
    const errors = await openTestMode(page, '');
    await page.evaluate((seed) => {
      const drv = window.__GAME_DRIVER__!;
      drv.startSpireCombat(seed, { lordId: 'architect', ascension: 0 });
      for (let i = 0; i < 5; i++) drv.dispatch({ type: 'PLACE_CANDIDATE', coord: drv.getOpenBuildHexes(1)[0]! });
      drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
      for (let i = 0; i < 5; i++) drv.dispatch({ type: 'PLACE_CANDIDATE', coord: drv.getOpenBuildHexes(1)[0]! });
      drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
    }, SEED);

    // 1. Wave preview panel is visible on Spire combat floor
    await expect(page.locator('#panel-waves')).toBeVisible();

    // 2. Start combat, inject all 6 new archetypes + PHASER Blinker into spawnQueue via saved run, step 150 frames in PixiJS v8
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
        { time: 0.4, archetype: 'CHANTER', hp: 1400 },
        { time: 0.45, archetype: 'PRISM_SHELL', hp: 1600 },
      ];
      window.localStorage.setItem('spire_of_prisms_v1_active_run', JSON.stringify(parsed));
      drv.continueSavedRun();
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
