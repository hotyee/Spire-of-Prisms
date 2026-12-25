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

test.describe('Spire 2.0 Non-Combat Nodes, 4 Schools, Terraform & Meta E2E', () => {
  test('4-node Spire map shows only combat/elite/shop/boss and Black Market removes hand-card services', async ({
    page,
  }) => {
    const errors = await openTestMode(page, '&renderer=canvas2d');

    // 1. Verify Spire map contains zero retired node labels
    await page.evaluate((seed) => {
      window.__GAME_DRIVER__!.startSpireRun(seed, { lordId: 'architect', ascension: 0 });
    }, SEED);

    const mapOverlay = page.locator('#spire-map-overlay');
    await expect(mapOverlay).toBeVisible();
    await expect(mapOverlay).not.toContainText('祭壇');
    await expect(mapOverlay).not.toContainText('奇遇');
    await expect(mapOverlay).not.toContainText('營地');

    // 2. Open a Black Market shop node at A0 -> +5 repair pack, zero hand-card service buttons
    await page.evaluate((seed) => {
      const drv = window.__GAME_DRIVER__!;
      drv.startSpireRun(seed, { lordId: 'architect', ascension: 0 });
      const raw = window.localStorage.getItem('spire_of_prisms_v1_active_run')!;
      const parsed = JSON.parse(raw) as {
        state: { gold: number; hp: number; spire: { graph: Array<{ id: string; floor: number; kind: string }> } };
      };
      parsed.state.gold = 300;
      parsed.state.hp = 8;
      const f0 = parsed.state.spire.graph.find((n) => n.floor === 0)!;
      f0.kind = 'shop';
      window.localStorage.setItem('spire_of_prisms_v1_active_run', JSON.stringify(parsed));
      drv.continueSavedRun();
      drv.dispatch({ type: 'SELECT_SPIRE_NODE', nodeId: f0.id });
    }, SEED);

    await expect(page.locator('#btn-leave-spire-shop')).toBeVisible();
    await expect(page.locator('[data-market-copy]')).toHaveCount(0);
    await expect(page.locator('[data-market-upg]')).toHaveCount(0);
    await expect(page.locator('[data-market-rm]')).toHaveCount(0);
    await expect(page.locator('[data-buy-shop]', { hasText: '+5' })).toBeVisible();

    // Leaving shop returns cleanly to Spire map
    await page.locator('#btn-leave-spire-shop').click();
    await expect(mapOverlay).toBeVisible();

    // 3. Verify A3 displays +3 repair pack and S2R-B01 disables healing
    await page.evaluate((seed) => {
      const drv = window.__GAME_DRIVER__!;
      drv.startSpireRun(seed, { lordId: 'architect', ascension: 3 });
      const raw = window.localStorage.getItem('spire_of_prisms_v1_active_run')!;
      const parsed = JSON.parse(raw) as {
        state: {
          gold: number;
          hp: number;
          relics: string[];
          spire: { graph: Array<{ id: string; floor: number; kind: string }> };
        };
      };
      parsed.state.gold = 300;
      parsed.state.hp = 8;
      parsed.state.relics.push('S2R-B01');
      const f0 = parsed.state.spire.graph.find((n) => n.floor === 0)!;
      f0.kind = 'shop';
      window.localStorage.setItem('spire_of_prisms_v1_active_run', JSON.stringify(parsed));
      drv.continueSavedRun();
      drv.dispatch({ type: 'SELECT_SPIRE_NODE', nodeId: f0.id });
    }, SEED);

    const a3HealBtn = page.locator('[data-buy-shop]', { hasText: '+3' });
    await expect(a3HealBtn).toBeVisible();
    await expect(a3HealBtn).toBeDisabled();
    await expect(a3HealBtn).toContainText('禁用');

    expect(errors).toEqual([]);
  });

  test('School: prism_lens (geometer) starts with 2 ancient prisms (no starting gemBag gem) & prism_weaver (gambler) starts with 2 support gems & equips cross-color gem', async ({
    page,
  }) => {
    const errors = await openTestMode(page, '&renderer=canvas2d');

    // 1. Prism Lens school: starts with 2 ancient_prism cards and boosted blue draw weight (0 starting gemBag gems)
    await page.evaluate((seed) => {
      const drv = window.__GAME_DRIVER__!;
      drv.startSpireCombat(seed, { lordId: 'geometer', ascension: 0 });
      for (let i = 0; i < 5; i++) {
        drv.dispatch({ type: 'PLACE_CANDIDATE', coord: drv.getOpenBuildHexes(1)[0]! });
      }
      drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
    }, SEED);
    await expect(page.locator('#panel-inventory [data-bag-equip]')).toHaveCount(0);
    const prismCardCount = await page.locator('[data-terraform-uid]', { hasText: '古代稜鏡' }).count();
    expect(prismCardCount).toBe(2);

    // 2. Prism Weaver school: starts with 2 distinct primary support gems in gemBag
    await page.evaluate((seed) => {
      const drv = window.__GAME_DRIVER__!;
      drv.startSpireCombat(seed, { lordId: 'gambler', ascension: 0 });
      for (let i = 0; i < 5; i++) {
        drv.dispatch({ type: 'PLACE_CANDIDATE', coord: drv.getOpenBuildHexes(1)[0]! });
      }
      drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
      drv.setTowerTierForTest(drv.getTowerIds()[0]!, 3);
      drv.dispatch({ type: 'SELECT_TOWER', towerId: drv.getTowerIds()[0]! });
    }, SEED);
    await expect(page.locator('#panel-inventory [data-bag-equip]')).toHaveCount(2);
    const equipBtn = page.locator('#panel-inspector [data-equip-bag="0"]');
    await expect(equipBtn).toBeVisible();
    await equipBtn.click();
    await expect(page.locator('#panel-inventory [data-bag-equip]')).toHaveCount(1);

    expect(errors).toEqual([]);
  });

  test('School: sculptor (alchemist) enters PLACE_5 with Plan B kit, enables #btn-move-slate, and removes legacy wall/core UI', async ({
    page,
  }) => {
    const errors = await openTestMode(page, '&renderer=canvas2d');

    await page.evaluate((seed) => {
      const drv = window.__GAME_DRIVER__!;
      drv.startSpireCombat(seed, { lordId: 'alchemist', ascension: 0 });
    }, SEED);

    expect(await page.evaluate(() => window.__GAME_DRIVER__!.getPhase())).toBe('PLACE_5');
    // Plan B start kit: 2 checkpoints + 2 spatial slates = 4 hand cards (PR #149 2/1/1)
    await expect(page.locator('[data-terraform-uid]')).toHaveCount(4);
    await expect(page.locator('#btn-place-wall')).toHaveCount(0);
    await expect(page.locator('#hud-terrain-core')).toHaveCount(0);

    // Move slate button starts disabled until a slate is placed on the board
    const moveBtn = page.locator('#btn-move-slate');
    await expect(moveBtn).toBeVisible();
    await expect(moveBtn).toBeDisabled();

    // Place a slate card using real board dispatch/click so #btn-move-slate activates
    const firstSlateUid = await page
      .locator('[data-terraform-uid]')
      .filter({ hasNotText: '中繼點' })
      .first()
      .getAttribute('data-terraform-uid');
    expect(firstSlateUid).toBeTruthy();
    await page.evaluate((uid) => {
      const drv = window.__GAME_DRIVER__!;
      const target = drv.getOpenBuildHexes(2)[0]!;
      drv.dispatch({ type: 'APPLY_TERRAFORM_CARD', cardUid: uid!, coord: target });
    }, firstSlateUid);

    await expect(moveBtn).toBeEnabled();
    await expect(moveBtn).toContainText('(1)');
    await moveBtn.click();
    await expect(page.locator('#mode-banner')).toContainText('選取石板');
    await page.locator('#btn-cancel-mode').click();
    await expect(page.locator('#mode-banner')).toBeHidden();

    // Place 5 candidates and build to enter PREP, verifying #hud-sculptor-kit appears
    await page.evaluate(() => {
      const drv = window.__GAME_DRIVER__!;
      for (let guard = 0; guard < 12 && drv.getPhase() === 'PLACE_5'; guard++) {
        const hexes = drv.getOpenBuildHexes(5);
        for (let i = 0; i < 5 && drv.getCandidateCount() < 5; i++) {
          drv.dispatch({ type: 'PLACE_CANDIDATE', coord: hexes[i]! });
        }
        if (drv.getCandidateCount() === 5) {
          drv.dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 });
        }
      }
    });

    await expect(page.locator('#hud-sculptor-kit')).toBeVisible();
    await expect(page.locator('#hud-sculptor-kit')).toContainText('祭壇×1.3');
    await expect(page.locator('#btn-move-slate')).toBeEnabled();

    expect(errors).toEqual([]);
  });

  test('Melt extra gems button builds tower and grants +16G in Spire 2.0', async ({ page }) => {
    const errors = await openTestMode(page, '&renderer=canvas2d');

    await page.evaluate((seed) => {
      const drv = window.__GAME_DRIVER__!;
      drv.startSpireCombat(seed, { lordId: 'architect', ascension: 0 });
      for (let i = 0; i < 5; i++) {
        drv.dispatch({ type: 'PLACE_CANDIDATE', coord: drv.getOpenBuildHexes(1)[0]! });
      }
    }, SEED);

    await expect(page.locator('#hud-gold')).toContainText('35');
    await expect(page.locator('#btn-confirm-melt')).toBeVisible();
    await page.locator('#btn-confirm-melt').click();
    await expect(page.locator('#hud-gold')).toContainText('51');
    expect(await page.evaluate(() => window.__GAME_DRIVER__!.getTowerIds().length)).toBe(1);

    expect(errors).toEqual([]);
  });

  test('Mobile portrait 390x844: actual terraform card tap -> two-step touch preview -> confirm placement', async ({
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

    // Give the player a clean terrain card in terraformHand and enter a Spire combat board
    await page.evaluate((seed) => {
      const drv = window.__GAME_DRIVER__!;
      drv.startSpireCombat(seed, { lordId: 'architect', ascension: 0 });
      const raw = window.localStorage.getItem('spire_of_prisms_v1_active_run')!;
      const parsed = JSON.parse(raw) as {
        state: { spire: { terraformHand: Array<Record<string, unknown>> } };
      };
      parsed.state.spire.terraformHand = [
        { uid: 'tf_e2e_1', kind: 'slate', slateId: 'slate_repulse', name: '震盪回推板', badge: '💨', description: '鋪設空間石板' },
      ];
      window.localStorage.setItem('spire_of_prisms_v1_active_run', JSON.stringify(parsed));
      drv.continueSavedRun();
    }, SEED);

    const cardBtn = page.locator('[data-terraform-uid="tf_e2e_1"]');
    await expect(cardBtn).toBeVisible();
    await cardBtn.click();
    await expect(page.locator('#mode-banner')).toBeVisible();

    // Two-step touch preview on an open hex near center, then confirm
    const targetHex = await page.evaluate(() => window.__GAME_DRIVER__!.getOpenBuildHexes(1)[0]!);
    const targetPt = await page.evaluate((c) => window.__GAME_DRIVER__!.hexToClientPoint(c), targetHex);
    await dispatchTouchTap(page, targetPt.clientX, targetPt.clientY, 501);
    await expect(page.locator('#touch-action-bar')).toBeVisible();
    await expect(page.locator('#btn-touch-confirm')).toBeVisible();
    await page.locator('#btn-touch-confirm').click();
    await expect(page.locator('#mode-banner')).toBeHidden();
    await expect(cardBtn).toHaveCount(0);

    expect(errors).toEqual([]);
    await context.close();
  });

  test('Intro cinematic skips on click, Hall of Fame modal opens/closes, and ?seed= URL imports run config', async ({
    browser,
  }) => {
    // 1. Normal mode (no ?testMode=1) shows intro cinematic (or skips cleanly on click) and reaches Title Screen
    const ctx1 = await browser.newContext();
    const p1 = await ctx1.newPage();
    const e1 = await attachErrorGuard(p1);
    await p1.goto('/?renderer=canvas2d');
    const intro = p1.locator('#intro-cinematic');
    if (await intro.isVisible()) {
      await intro.click();
    }
    await expect(p1.locator('#title-screen')).toBeVisible();
    await expect(p1.locator('#btn-title-hof')).toBeVisible();
    await p1.locator('#btn-title-hof').click();
    await expect(p1.locator('#btn-hof-close')).toBeVisible();
    await p1.locator('#btn-hof-wins').click();
    await p1.locator('#btn-hof-all').click();
    await p1.locator('#btn-hof-close').click();
    expect(e1).toEqual([]);
    await ctx1.close();

    // 2. ?seed=SOP-A3-GEO-42 URL import populates seed code launch without crashing
    const ctx2 = await browser.newContext();
    const p2 = await ctx2.newPage();
    const e2 = await attachErrorGuard(p2);
    await p2.goto('/?testMode=1&renderer=canvas2d&seed=SOP-A3-GEO-42');
    await p2.waitForFunction(() => typeof window.__GAME_DRIVER__ === 'object');
    await expect(p2.locator('#title-screen')).toBeVisible();
    await expect(p2.locator('#btn-title-spire')).toBeVisible();
    expect(e2).toEqual([]);
    await ctx2.close();
  });
});
