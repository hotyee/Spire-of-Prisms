import { describe, expect, it } from 'vitest';
import { dealDamageToEnemy, spawnEnemy } from '../../src/core/combat';
import { hexKey } from '../../src/core/hex';
import { createSpireRunState, dispatchCommand } from '../../src/core/simulation';
import { canPlaceTerraformCard, createTerraformCard } from '../../src/core/terraform';
import { stepCombatTick } from '../../src/core/waves';

describe('Sculptor playtest bugfixes (PR-A)', () => {
  it('emits ring + clear float text on slate_alchemy kill and grants +4G', () => {
    const state = createSpireRunState(42, { schoolId: 'sculptor' });
    state.phase = 'COMBAT';
    const enemy = spawnEnemy(state, 'GRUNT', 50);
    state.slates = { [hexKey(enemy.currentHex)]: 'slate_alchemy' };
    const goldBefore = state.gold;

    dealDamageToEnemy(state, enemy, 200, { sourceTower: null, isTrueDamage: true });

    expect(state.gold).toBeGreaterThanOrEqual(goldBefore + 4);
    expect(state.visualEvents.some((v) => v.kind === 'ring' && v.color === '#fbbf24')).toBe(true);
    expect(state.visualEvents.some((v) => v.kind === 'float_text' && v.text?.includes('煉金+4G'))).toBe(true);
  });

  it('rejects placing a path slate directly on a maze wall so walls are never silently wiped', () => {
    const state = createSpireRunState(43, { schoolId: 'sculptor' });
    const wallCoord = { q: 5, r: 5 };
    state.tiles[hexKey(wallCoord)] = 'wall';
    const card = createTerraformCard(state, 'slate', { slateId: 'slate_alchemy' });
    state.spire!.terraformHand.push(card);

    const check = canPlaceTerraformCard(state, card.uid, wallCoord);
    expect(check.valid).toBe(false);
    expect(check.reason).toContain('空地');
    expect(state.tiles[hexKey(wallCoord)]).toBe('wall');

    const altarCard = createTerraformCard(state, 'slate', { slateId: 'slate_sniper' });
    state.spire!.terraformHand.push(altarCard);
    const altarCheck = canPlaceTerraformCard(state, altarCard.uid, wallCoord);
    expect(altarCheck.valid).toBe(false);
    expect(altarCheck.reason).toContain('石牆');
  });

  it('rejects UPGRADE_CHECKPOINT command since checkpoints are pure waypoints', () => {
    const state = createSpireRunState(45, { schoolId: 'sculptor' });
    state.gold = 200;
    const cp = { q: 5, r: 5 };
    state.tiles[hexKey(cp)] = 'checkpoint';
    state.map.checkpoints.push(cp);
    expect(dispatchCommand(state, { type: 'UPGRADE_CHECKPOINT', coord: cp })).toBe(false);
    expect(state.gold).toBe(200);
  });

  it('caps non-boss escort leak damage to 1 HP on Boss waves', () => {
    const state = createSpireRunState(44, { schoolId: 'sculptor' });
    state.phase = 'COMBAT';
    // Point active wave to boss waveDef (matches Spire combat node entry)
    const bossNode = state.spire!.graph.find((n) => n.kind === 'boss')!;
    state.spire!.currentNodeId = bossNode.id;
    state.map = { ...state.map, waves: [bossNode.waveDef!] };
    state.wave = 1;
    state.hp = 5;

    const herald = spawnEnemy(state, 'HERALD', 500);
    expect(herald.leakCost).toBe(5);
    herald.pathIndex = herald.path.length; // leak immediately

    stepCombatTick(state, 0.05);
    // On a boss wave, leaking a HERALD escort costs 1 HP (like a small mob), NOT 5
    expect(state.hp).toBe(4);
    expect(state.phase).not.toBe('DEFEAT');
  });
});
