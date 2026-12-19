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

async function dispatchTouchTap(page: Page, clientX: number, clientY: number, pointerId = 11): Promise<void> {
  await page.evaluate(
    ({ x, y, pid }) => {
      const canvas = document.getElementById('game-canvas')!;
      canvas.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          cancelable: true,
          pointerId: pid,
          pointerType: 'touch',
          clientX: x,
          clientY: y,
          isPrimary: true,
        }),
      );
      canvas.dispatchEvent(
        new PointerEvent('pointerup', {
          bubbles: true,
          cancelable: true,
          pointerId: pid,
          pointerType: 'touch',
          clientX: x,
          clientY: y,
          isPrimary: true,
        }),
      );
    },
    { x: clientX, y: clientY, pid: pointerId },
  );
}

test.describe('M3.6 Mobile Responsive & Touch UX E2E', () => {
  test('Portrait 390x844: single-hand tabbed dock, two-step touch preview/confirm, pinch-zoom & pan, dock collapse, and instant mode setting', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    const errors = await attachErrorGuard(page);

    await page.goto(`/?testMode=1&seed=${SEED}`);
    await page.waitForFunction(() => typeof window.__GAME_DRIVER__ === 'object');
    await page.evaluate(() => document.fonts.ready);

    // 1. Title screen fits 390px without horizontal overflow
    await expect(page.locator('#title-screen')).toBeVisible();
    const titleOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(titleOverflow).toBeLessThanOrEqual(1);

    // Verify Spire title screen primary CTA is visible, then enter deterministic test board
    await expect(page.locator('#btn-title-spire')).toBeVisible();
    await page.evaluate((s) => window.__GAME_DRIVER__!.startNewRun(s), SEED);
    await expect(page.locator('#title-screen')).toBeHidden();

    // 2. Portrait layout checks: full-width board, mobile tabs visible, desktop brand & legend hidden
    const layoutMetrics = await page.evaluate(() => {
      const canvasRect = document.getElementById('game-canvas')!.getBoundingClientRect();
      const brandDisplay = getComputedStyle(document.querySelector('.brand')!).display;
      const legendDisplay = getComputedStyle(document.querySelector('.legend-bar')!).display;
      const tabsDisplay = getComputedStyle(document.querySelector('.mobile-tabs')!).display;
      return {
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        canvasW: canvasRect.width,
        canvasH: canvasRect.height,
        brandDisplay,
        legendDisplay,
        tabsDisplay,
      };
    });
    expect(layoutMetrics.overflow).toBeLessThanOrEqual(1);
    expect(layoutMetrics.canvasW).toBeGreaterThanOrEqual(380);
    expect(layoutMetrics.canvasH).toBeGreaterThanOrEqual(280);
    expect(layoutMetrics.brandDisplay).toBe('none');
    expect(layoutMetrics.legendDisplay).toBe('none');
    expect(layoutMetrics.tabsDisplay).toBe('flex');

    // 3. Two-step Touch Preview-to-Confirm: tap #1 previews path delta without placing!
    const spot1 = await page.evaluate(() => window.__GAME_DRIVER__!.hexToClientPoint({ q: -2, r: 5 }));
    await dispatchTouchTap(page, spot1.clientX, spot1.clientY, 101);
    expect(await page.evaluate(() => window.__GAME_DRIVER__!.getCandidateCount())).toBe(0);
    await expect(page.locator('#touch-action-bar')).toBeVisible();
    await expect(page.locator('#touch-action-bar')).toContainText('預覽 #1');
    await expect(page.locator('#btn-touch-confirm')).toBeVisible();

    // Confirm via floating button -> places candidate #1 and shows floating Undo chip
    await page.locator('#btn-touch-confirm').click();
    expect(await page.evaluate(() => window.__GAME_DRIVER__!.getCandidateCount())).toBe(1);
    await expect(page.locator('#touch-action-bar')).toBeHidden();
    await expect(page.locator('#btn-board-undo')).toBeVisible();

    // Second placement via double-tap on the same hex!
    const spot2 = await page.evaluate(() => window.__GAME_DRIVER__!.hexToClientPoint({ q: -1, r: 5 }));
    await dispatchTouchTap(page, spot2.clientX, spot2.clientY, 102);
    expect(await page.evaluate(() => window.__GAME_DRIVER__!.getCandidateCount())).toBe(1);
    await dispatchTouchTap(page, spot2.clientX, spot2.clientY, 103);
    expect(await page.evaluate(() => window.__GAME_DRIVER__!.getCandidateCount())).toBe(2);

    // Floating Undo chip undoes last candidate
    await page.locator('#btn-board-undo').click();
    expect(await page.evaluate(() => window.__GAME_DRIVER__!.getCandidateCount())).toBe(1);

    // Tap Ancient Prism ([6,6] -> {q:3,r:6}) -> shows landmark tooltip in touch action bar
    const prismPt = await page.evaluate(() => window.__GAME_DRIVER__!.hexToClientPoint({ q: 3, r: 6 }));
    await dispatchTouchTap(page, prismPt.clientX, prismPt.clientY, 104);
    await expect(page.locator('#touch-action-bar')).toBeVisible();
    await expect(page.locator('#touch-action-bar')).toContainText('古代稜鏡');
    await page.locator('#btn-touch-cancel').click();
    await expect(page.locator('#touch-action-bar')).toBeHidden();

    // 4. Zoom buttons + 2-finger pinch-zoom + 1-finger pan + Reset
    await page.locator('#btn-zoom-in').click();
    const camAfterBtn = await page.evaluate(() => window.__GAME_DRIVER__!.getCamera());
    expect(camAfterBtn.zoom).toBeCloseTo(1.4, 2);
    await expect(page.locator('#btn-zoom-reset')).toBeVisible();

    // Two-finger pinch gesture increases zoom further without placing any stray candidate
    await page.evaluate(() => {
      const canvas = document.getElementById('game-canvas')!;
      const rect = canvas.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const fire = (type: string, pid: number, x: number, y: number) =>
        canvas.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            pointerId: pid,
            pointerType: 'touch',
            clientX: x,
            clientY: y,
          }),
        );
      fire('pointerdown', 201, cx - 30, cy);
      fire('pointerdown', 202, cx + 30, cy);
      fire('pointermove', 201, cx - 55, cy);
      fire('pointermove', 202, cx + 55, cy);
      fire('pointerup', 201, cx - 55, cy);
      fire('pointerup', 202, cx + 55, cy);
    });
    const camAfterPinch = await page.evaluate(() => window.__GAME_DRIVER__!.getCamera());
    expect(camAfterPinch.zoom).toBeGreaterThan(camAfterBtn.zoom + 0.3);
    expect(await page.evaluate(() => window.__GAME_DRIVER__!.getCandidateCount())).toBe(1);

    // Reset zoom
    await page.locator('#btn-zoom-reset').click();
    const camReset = await page.evaluate(() => window.__GAME_DRIVER__!.getCamera());
    expect(camReset).toEqual({ zoom: 1, panX: 0, panY: 0 });

    // 5. Tabbed bottom dock switching & collapse/expand expands board height
    await page.locator('[data-mobile-tab="waves"]').click();
    await expect(page.locator('#panel-waves')).toBeVisible();
    await expect(page.locator('#panel-action')).toBeHidden();

    const heightExpanded = await page.evaluate(
      () => document.getElementById('game-canvas')!.getBoundingClientRect().height,
    );
    await page.locator('#btn-dock-toggle').click();
    const heightCollapsed = await page.evaluate(
      () => document.getElementById('game-canvas')!.getBoundingClientRect().height,
    );
    expect(heightCollapsed).toBeGreaterThan(heightExpanded + 60);
    await page.locator('#btn-dock-toggle').click();
    await page.locator('[data-mobile-tab="action"]').click();
    await expect(page.locator('#panel-action')).toBeVisible();

    // 6. Toggle Settings -> Instant touch mode persists & places on single tap
    await page.locator('#btn-settings').click();
    await expect(page.locator('#set-touch-mode')).toContainText('預覽確認');
    await page.locator('#set-touch-mode').click();
    await expect(page.locator('#set-touch-mode')).toContainText('單點直放');
    await page.locator('#set-close').click();

    const spot3 = await page.evaluate(() => window.__GAME_DRIVER__!.hexToClientPoint({ q: 0, r: 5 }));
    await dispatchTouchTap(page, spot3.clientX, spot3.clientY, 105);
    expect(await page.evaluate(() => window.__GAME_DRIVER__!.getCandidateCount())).toBe(2);

    // 7. Regression check: placing 5 candidates grows bottom dock -> canvas backing buffer must resize to prevent aspect squish
    await page.evaluate(() => {
      const drv = window.__GAME_DRIVER__!;
      for (const c of [
        { q: 1, r: 5 },
        { q: 2, r: 5 },
        { q: -2, r: 7 },
      ]) {
        drv.dispatch({ type: 'PLACE_CANDIDATE', coord: c });
      }
    });
    const ratioCheck = await page.evaluate(() => {
      const c = document.getElementById('game-canvas') as HTMLCanvasElement;
      const rect = c.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      return {
        cssW: Math.round(rect.width),
        cssH: Math.round(rect.height),
        bufW: Math.round(c.width / dpr),
        bufH: Math.round(c.height / dpr),
      };
    });
    expect(Math.abs(ratioCheck.bufW - ratioCheck.cssW)).toBeLessThanOrEqual(2);
    expect(Math.abs(ratioCheck.bufH - ratioCheck.cssH)).toBeLessThanOrEqual(2);

    expect(errors).toEqual([]);
    await context.close();
  });

  test('Landscape 844x390: side-by-side board & compact tabbed sidebar with zero overflow', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 844, height: 390 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    const errors = await attachErrorGuard(page);

    await page.goto(`/?testMode=1&seed=${SEED}`);
    await page.waitForFunction(() => typeof window.__GAME_DRIVER__ === 'object');
    await page.evaluate(() => document.fonts.ready);

    await page.evaluate((s) => window.__GAME_DRIVER__!.startNewRun(s), SEED);
    await expect(page.locator('#title-screen')).toBeHidden();

    const metrics = await page.evaluate(() => {
      const boardRect = document.querySelector('.board-stage')!.getBoundingClientRect();
      const sideRect = document.getElementById('sidebar')!.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        boardW: boardRect.width,
        boardH: boardRect.height,
        sideW: sideRect.width,
        sideLeft: sideRect.left,
        tabsDisplay: getComputedStyle(document.querySelector('.mobile-tabs')!).display,
      };
    });

    expect(metrics.overflow).toBeLessThanOrEqual(1);
    expect(metrics.boardW).toBeGreaterThanOrEqual(480);
    expect(metrics.boardH).toBeGreaterThanOrEqual(300);
    expect(metrics.sideLeft).toBeGreaterThanOrEqual(metrics.boardW - 2);
    expect(metrics.sideW).toBeLessThanOrEqual(310);
    expect(metrics.tabsDisplay).toBe('flex');

    await page.locator('[data-mobile-tab="inventory"]').click();
    await expect(page.locator('#panel-inventory')).toBeVisible();
    await expect(page.locator('#panel-action')).toBeHidden();

    expect(errors).toEqual([]);
    await context.close();
  });

  test('Gate 4 mobile regressions: pan suppresses compat click, pin_dir tap jitter previews instead of locking, undo exits socket_target, and portrait boss-banner clears zoom chips', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    const errors = await attachErrorGuard(page);

    await page.goto(`/?testMode=1&seed=1`);
    await page.waitForFunction(() => typeof window.__GAME_DRIVER__ === 'object');
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => window.__GAME_DRIVER__!.startNewRun(1));

    // 1. P2 #3: Portrait boss-banner top offset clears top-right zoom controls (48px)
    const bossTop = await page.evaluate(() => getComputedStyle(document.getElementById('boss-banner')!).top);
    expect(bossTop).toBe('48px');

    // 2. P1 #1: Zoomed 1-finger touch pan (10px) + subsequent browser compat click must NOT place a candidate
    await page.locator('#btn-zoom-in').click();
    const panPt = await page.evaluate(() => window.__GAME_DRIVER__!.hexToClientPoint({ q: -2, r: 5 }));
    await page.evaluate(({ x, y }) => {
      const c = document.getElementById('game-canvas')!;
      c.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          cancelable: true,
          pointerId: 301,
          pointerType: 'touch',
          clientX: x,
          clientY: y,
        }),
      );
      c.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          cancelable: true,
          pointerId: 301,
          pointerType: 'touch',
          clientX: x + 10,
          clientY: y,
        }),
      );
      c.dispatchEvent(
        new PointerEvent('pointerup', {
          bubbles: true,
          cancelable: true,
          pointerId: 301,
          pointerType: 'touch',
          clientX: x + 10,
          clientY: y,
        }),
      );
      // Simulated mobile compatibility click immediately after pan
      c.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x + 10, clientY: y }));
    }, { x: panPt.clientX, y: panPt.clientY });
    expect(await page.evaluate(() => window.__GAME_DRIVER__!.getCandidateCount())).toBe(0);
    await page.locator('#btn-zoom-reset').click();

    // 3. P2 #6: Entering socket_target mode with 5 candidates and tapping #btn-board-undo exits socket_target cleanly
    await page.evaluate(() => {
      const drv = window.__GAME_DRIVER__!;
      for (const c of [
        { q: -2, r: 5 },
        { q: -1, r: 5 },
        { q: 0, r: 5 },
        { q: 1, r: 5 },
        { q: 2, r: 5 },
      ]) {
        drv.dispatch({ type: 'PLACE_CANDIDATE', coord: c });
      }
      drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
      for (const c of [
        { q: -2, r: 7 },
        { q: -1, r: 7 },
        { q: 0, r: 7 },
        { q: 1, r: 7 },
        { q: 2, r: 7 },
      ]) {
        drv.dispatch({ type: 'PLACE_CANDIDATE', coord: c });
      }
    });
    await page.locator('#btn-confirm-socket').click();
    await expect(page.locator('#mode-banner')).toBeVisible();
    await page.locator('#btn-board-undo').click();
    await expect(page.locator('#mode-banner')).toBeHidden();
    expect(await page.evaluate(() => window.__GAME_DRIVER__!.getCandidateCount())).toBe(4);

    // 4. P1 #2: Blue Tower in pin_dir mode with 2px touch jitter shows preview bar instead of locking on first tap
    const blueBuilt = await page.evaluate(() => {
      const drv = window.__GAME_DRIVER__!;
      // Complete second draw to find/build a blue tower if present, or check existing tower
      drv.dispatch({ type: 'PLACE_CANDIDATE', coord: { q: 2, r: 7 } });
      drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
      // Ensure we test with a Blue tower by trying seed 42 draw if needed
      return drv.getTowerIds();
    });
    // Use seed 3 (or check existing tower inspector) — let's build on a known Blue seed (seed 42 cand 1/etc.)
    expect(blueBuilt.length).toBeGreaterThanOrEqual(2);
    // Find a seed with a Blue candidate #0 quickly via driver
    const foundBlue = await page.evaluate(() => {
      const drv = window.__GAME_DRIVER__!;
      for (let sd = 1; sd <= 20; sd++) {
        drv.startNewRun(sd);
        for (const c of [
          { q: -2, r: 5 },
          { q: -1, r: 5 },
          { q: 0, r: 5 },
          { q: 1, r: 5 },
          { q: 2, r: 5 },
        ]) {
          drv.dispatch({ type: 'PLACE_CANDIDATE', coord: c });
        }
        for (let i = 0; i < 5; i++) {
          const prevIds = drv.getTowerIds();
          drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: i });
          const newId = drv.getTowerIds().find((id) => !prevIds.includes(id));
          if (newId !== undefined) {
            drv.dispatch({ type: 'SELECT_TOWER', towerId: newId });
            if (document.getElementById('btn-pin-dir')) {
              return true;
            }
          }
          break;
        }
      }
      return false;
    });
    expect(foundBlue).toBe(true);
    await page.locator('[data-mobile-tab="inspector"]').click();
    await page.locator('#btn-pin-dir').click();
    await expect(page.locator('#mode-banner')).toBeVisible();

    const aimPt = await page.evaluate(() => window.__GAME_DRIVER__!.hexToClientPoint({ q: 2, r: 5 }));
    await page.evaluate(({ x, y }) => {
      const c = document.getElementById('game-canvas')!;
      c.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          cancelable: true,
          pointerId: 401,
          pointerType: 'touch',
          clientX: x,
          clientY: y,
        }),
      );
      // 2px finger jitter must NOT prematurely confirm pin_dir on first tap
      c.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          cancelable: true,
          pointerId: 401,
          pointerType: 'touch',
          clientX: x + 2,
          clientY: y + 1,
        }),
      );
      c.dispatchEvent(
        new PointerEvent('pointerup', {
          bubbles: true,
          cancelable: true,
          pointerId: 401,
          pointerType: 'touch',
          clientX: x + 2,
          clientY: y + 1,
        }),
      );
    }, { x: aimPt.clientX, y: aimPt.clientY });

    // Must remain in pin_dir mode with preview confirm bar open!
    await expect(page.locator('#mode-banner')).toBeVisible();
    await expect(page.locator('#touch-action-bar')).toBeVisible();
    await expect(page.locator('#btn-touch-confirm')).toContainText('鎖定方向');

    // Explicit confirm locks direction and closes mode-banner
    await page.locator('#btn-touch-confirm').click();
    await expect(page.locator('#mode-banner')).toBeHidden();
    await expect(page.locator('#touch-action-bar')).toBeHidden();

    expect(errors).toEqual([]);
    await context.close();
  });
});
