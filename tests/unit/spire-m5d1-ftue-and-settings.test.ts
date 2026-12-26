import { describe, expect, it } from 'vitest';
import { createSpireRunState, createTerraformCard } from '../../src/core/simulation';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  SAVE_SLOT_SETTINGS,
  saveSettings,
} from '../../src/platform/storage';
import type { PlatformAdapter } from '../../src/platform/types';
import { COLORBLIND_SYMBOLS, formatGemSymbol, resolveFtueStep } from '../../src/ui/ftue-guide';

function createMemoryPlatform(): PlatformAdapter {
  const store = new Map<string, string>();
  return {
    kind: 'web',
    isDemo: false,
    writeSave(slot, data) {
      store.set(slot, data);
      return true;
    },
    loadSave(slot) {
      return store.get(slot) ?? null;
    },
    clearSave(slot) {
      store.delete(slot);
    },
    unlockAchievement() {},
  };
}

describe('Spire M5-D1: FTUE progressive guide & colorblind settings', () => {
  it('resolves FTUE steps progressively and hides when dismissed or past floor 3', () => {
    const state = createSpireRunState(20260530);

    // Floor 0 SPIRE_MAP -> pick_node
    expect(resolveFtueStep(state, false)?.id).toBe('pick_node');
    expect(resolveFtueStep(state, true)).toBeNull();

    // PLACE_5 -> place_5
    state.phase = 'PLACE_5';
    expect(resolveFtueStep(state, false)?.id).toBe('place_5');

    // PREP -> start_wave
    state.phase = 'PREP';
    expect(resolveFtueStep(state, false)?.id).toBe('start_wave');

    // Holding a terraform card early on floor >= 1 -> use_terraform takes priority
    state.spire!.totalFloorsCleared = 1;
    state.spire!.terraformHand.push(createTerraformCard(state, 'slate', { slateId: 'slate_sniper' }));
    expect(resolveFtueStep(state, false)?.id).toBe('use_terraform');

    // Past floor 3 with empty hand -> hidden
    state.spire!.terraformHand = [];
    state.spire!.totalFloorsCleared = 3;
    expect(resolveFtueStep(state, false)).toBeNull();

    // Pending expansion modal hides guide
    state.spire!.totalFloorsCleared = 0;
    state.spire!.pendingExpansion = { options: ['ring', 'waist', 'long_axis'] };
    expect(resolveFtueStep(state, false)).toBeNull();
  });

  it('persists tutorialDismissed and colorblindMode with backward-compatible defaults', () => {
    const platform = createMemoryPlatform();
    expect(loadSettings(platform).tutorialDismissed).toBe(false);
    expect(loadSettings(platform).colorblindMode).toBe(false);

    // Legacy settings JSON missing new keys defaults to false
    platform.writeSave(SAVE_SLOT_SETTINGS, JSON.stringify({ muted: true, volume: 0.5 }));
    const migrated = loadSettings(platform);
    expect(migrated.muted).toBe(true);
    expect(migrated.tutorialDismissed).toBe(false);
    expect(migrated.colorblindMode).toBe(false);

    // Saving toggles round-trips cleanly
    saveSettings(platform, { ...DEFAULT_SETTINGS, tutorialDismissed: true, colorblindMode: true });
    const loaded = loadSettings(platform);
    expect(loaded.tutorialDismissed).toBe(true);
    expect(loaded.colorblindMode).toBe(true);
  });

  it('maps each gem color to a unique geometric symbol when colorblindMode is enabled', () => {
    const symbols = Object.values(COLORBLIND_SYMBOLS);
    expect(new Set(symbols).size).toBe(5);
    expect(formatGemSymbol('red', false)).toBe('◆');
    expect(formatGemSymbol('red', true)).toBe('▲');
    expect(formatGemSymbol('green', true)).toBe('■');
    expect(formatGemSymbol('purple', true)).toBe('✦');
  });
});
