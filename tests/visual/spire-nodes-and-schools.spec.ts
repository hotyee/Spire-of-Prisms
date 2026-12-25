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
  test('Non-combat nodes: campfire 4-pick-1, shrine 3-pick-1, and Spire 2.0 dynamic event resolve cleanly', async ({
    page,
  }) => {
    const errors = await openTestMode(page, '&renderer=canvas2d');

    // 1. Campfire 4-pick-1 (rest / upgrade / copy / salvage)
    await page.evaluate((seed) => {
      const drv = window.__GAME_DRIVER__!;
      drv.startSpireRun(seed, { lordId: 'architect', ascension: 0 });
      const raw = window.localStorage.getItem('spire_of_prisms_v1_active_run')!;
      const parsed = JSON.parse(raw) as { state: { spire: { pendingCampfire?: boolean } } };
      parsed.state.spire.pendingCampfire = true;
      window.localStorage.setItem('spire_of_prisms_v1_active_run', JSON.stringify(parsed));
      drv.continueSavedRun();
    }, SEED);

    await expect(page.locator('#spire-map-overlay')).toBeVisible();
    await expect(page.locator('[data-campfire="rest"]')).toBeVisible();
    await expect(page.locator('[data-campfire="upgrade"]')).toBeVisible();
    await expect(page.locator('[data-campfire="copy"]')).toBeVisible();
    await expect(page.locator('[data-campfire="salvage"]')).toBeVisible();
    await page.locator('[data-campfire="salvage"]').click();
    await expect(page.locator('[data-campfire="salvage"]')).toHaveCount(0);

    // 2. Shrine 3-pick-1
    await page.evaluate(() => {
      const drv = window.__GAME_DRIVER__!;
      const raw = window.localStorage.getItem('spire_of_prisms_v1_active_run')!;
      const parsed = JSON.parse(raw) as {
        state: { spire: { pendingShrineChoices?: Array<Record<string, unknown>> } };
      };
      parsed.state.spire.pendingShrineChoices = [
        { uid: 'sh1', kind: 'slate', slateId: 'slate_repulse', name: '震盪回推板', badge: '💨', description: '測試石板卡 1' },
        { uid: 'sh2', kind: 'slate', slateId: 'slate_vortex', name: '引力漩渦板', badge: '🌀', description: '測試石板卡 2' },
        { uid: 'sh3', kind: 'slate', slateId: 'slate_stasis', name: '凝時沙漏板', badge: '⏳', description: '測試石板卡 3' },
      ];
      window.localStorage.setItem('spire_of_prisms_v1_active_run', JSON.stringify(parsed));
      drv.continueSavedRun();
    });
    await expect(page.locator('[data-shrine-idx]')).toHaveCount(3);
    await page.locator('[data-shrine-idx="0"]').click();
    await expect(page.locator('[data-shrine-idx]')).toHaveCount(0);

    // 3. Spire 2.0 dynamic event (s2e_forgotten_anvil -> choice 1 grants +35G)
    const goldBefore = await page.evaluate(() => {
      const drv = window.__GAME_DRIVER__!;
      const raw = window.localStorage.getItem('spire_of_prisms_v1_active_run')!;
      const parsed = JSON.parse(raw) as {
        state: { gold: number; spire: { pendingSpire2EventId?: string } };
      };
      parsed.state.spire.pendingSpire2EventId = 's2e_forgotten_anvil';
      window.localStorage.setItem('spire_of_prisms_v1_active_run', JSON.stringify(parsed));
      drv.continueSavedRun();
      return parsed.state.gold;
    });
    await expect(page.locator('[data-event-idx="1"]')).toBeVisible();
    await page.locator('[data-event-idx="1"]').click();
    await expect(page.locator('[data-event-idx]')).toHaveCount(0);
    await expect(page.locator('#hud-gold')).toContainText(String(goldBefore + 35));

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
