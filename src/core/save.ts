import { getMaxPoolLevel } from './build';
import { GEM_COLORS, MAPS_BY_ID } from './data';
import { assertInvariants } from './invariants';
import { buildElevationForMap, getTowerMaxElementSockets } from './state';
import type { GameState } from './types';

export const SAVE_FORMAT_VERSION = 3; // v3 (M5-E2): player-chosen Spire shapes; older saves are discarded

export interface SerializedRunSave {
  version: number;
  state: GameState;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function serializeState(state: GameState): string {
  const payload: SerializedRunSave = {
    version: SAVE_FORMAT_VERSION,
    state,
  };
  return JSON.stringify(payload);
}

/**
 * Parses, structurally validates, re-attaches canonical MapDef, and enforces all
 * core invariants on a serialized run save. Throws on any malformed/corrupted payload.
 */
export function deserializeState(rawJson: string): GameState {
  const parsed: unknown = JSON.parse(rawJson);
  if (!isPlainObject(parsed) || parsed.version !== SAVE_FORMAT_VERSION || !isPlainObject(parsed.state)) {
    throw new Error(`Unsupported or malformed save payload version: ${String(isPlainObject(parsed) ? parsed.version : typeof parsed)}`);
  }

  const raw = parsed.state;
  const mapIndex = raw.mapIndex;
  const mapId = raw.mapId;
  if (typeof mapIndex !== 'number' || !Number.isInteger(mapIndex) || mapIndex < 0) {
    throw new Error(`Invalid mapIndex in save payload: ${String(mapIndex)}`);
  }
  const isSpireSave =
    isPlainObject(raw.spire) && typeof mapId === 'string' && /^spire_act_[123]$/.test(mapId);
  if (typeof mapId !== 'string' || (!isSpireSave && !MAPS_BY_ID[mapId])) {
    throw new Error(`Corrupt save payload: invalid mapId=${String(mapId)}`);
  }

  // Structural shape validation before invariant check so corrupt saves fail cleanly instead of TypeError
  const requiredArrays = [
    'towers',
    'candidates',
    'path',
    'restoredPrisms',
    'ruleCoreBag',
    'relics',
    'enemies',
    'hazards',
    'spawnQueue',
    'visualEvents',
    'soundQueue',
  ] as const;
  for (const field of requiredArrays) {
    if (!Array.isArray(raw[field])) {
      throw new Error(`Corrupt save payload: state.${field} must be an array`);
    }
  }
  if (!isPlainObject(raw.tiles)) {
    throw new Error('Corrupt save payload: state.tiles must be an object');
  }
  if (!isPlainObject(raw.terrain)) {
    throw new Error('Corrupt save payload: state.terrain must be an object');
  }
  if (!isPlainObject(raw.colorDryStreak)) {
    throw new Error('Corrupt save payload: state.colorDryStreak must be an object');
  }
  for (const col of GEM_COLORS) {
    if (typeof raw.colorDryStreak[col] !== 'number' || !Number.isFinite(raw.colorDryStreak[col])) {
      throw new Error(`Corrupt save payload: state.colorDryStreak.${col} must be a finite number`);
    }
  }
  const validPhases = new Set(['SPIRE_MAP', 'PLACE_5', 'PREP', 'COMBAT', 'REWARD', 'VICTORY', 'DEFEAT']);
  if (typeof raw.phase !== 'string' || !validPhases.has(raw.phase)) {
    throw new Error(`Corrupt save payload: invalid state.phase=${String(raw.phase)}`);
  }
  if (
    raw.overloadTowerId !== null &&
    (typeof raw.overloadTowerId !== 'number' || !Number.isInteger(raw.overloadTowerId))
  ) {
    throw new Error(`Corrupt save payload: invalid state.overloadTowerId=${String(raw.overloadTowerId)}`);
  }
  if (!isPlainObject(raw.runConfig) || !Array.isArray(raw.runConfig.unlockedFeatures)) {
    throw new Error('Corrupt save payload: incompatible or missing state.runConfig');
  }

  // Re-attach canonical MapDef reference from validated config (Spire runs persist their dynamic map)
  const st = raw as unknown as GameState;
  if (!isSpireSave) {
    st.map = MAPS_BY_ID[mapId]!;
  }
  if (!st.runConfig.mapId) {
    st.runConfig.mapId = mapId;
  }
  if (raw.elevation === undefined) {
    st.elevation = buildElevationForMap(st.map);
  } else if (!isPlainObject(raw.elevation)) {
    throw new Error('Corrupt save payload: state.elevation must be an object');
  }
  if (raw.endlessMode === undefined) {
    st.endlessMode = false;
  } else if (typeof raw.endlessMode !== 'boolean') {
    throw new Error('Corrupt save payload: state.endlessMode must be a boolean');
  }
  if (raw.gemBag === undefined) {
    st.gemBag = [];
  } else if (!Array.isArray(raw.gemBag)) {
    throw new Error('Corrupt save payload: state.gemBag must be an array');
  }

  // M3.15 legacy v1 migration: deduplicate same-color support gems on towers, preserving displaced gems in gemBag
  if (Array.isArray(st.towers)) {
    for (const t of st.towers) {
      if (!t || !Array.isArray(t.elementSockets) || t.elementSockets.length <= 1) continue;
      const bestByColor = new Map<string, number>();
      const kept: typeof t.elementSockets = [];
      for (const s of t.elementSockets) {
        if (!s || typeof s !== 'object' || typeof s.color !== 'string' || s.color === t.color) {
          kept.push(s);
          continue;
        }
        const prevIdx = bestByColor.get(s.color);
        if (prevIdx === undefined) {
          bestByColor.set(s.color, kept.length);
          kept.push(s);
        } else {
          const prev = kept[prevIdx]!;
          const sScore = (s.tier ?? 0) * 10 + (s.overcharge ?? 0);
          const pScore = (prev.tier ?? 0) * 10 + (prev.overcharge ?? 0);
          if (sScore > pScore) {
            st.gemBag.push(prev);
            kept[prevIdx] = s;
          } else {
            st.gemBag.push(s);
          }
        }
      }
      t.elementSockets = kept;
    }
  }

  // PR-2 migration: clamp poolLevel to 3-Act cap, strip retired terrain fields, and pop excess sockets
  if (typeof st.poolLevel === 'number' && Number.isInteger(st.poolLevel)) {
    const maxPool = getMaxPoolLevel(st);
    if (st.poolLevel > maxPool) st.poolLevel = maxPool;
    if (st.poolLevel < 1) st.poolLevel = 1;
  }
  const legacyState = st as unknown as Record<string, unknown>;
  delete legacyState.fusedTerrain;
  delete legacyState.terrainCoreLevel;
  delete legacyState.tempTerrainKeys;
  if (st.spire) {
    delete (st.spire as unknown as Record<string, unknown>).sculptorWallsRemaining;
    const validCardKinds = new Set(['checkpoint', 'ancient_prism', 'ember_crucible', 'arc_pylon', 'slate']);
    if (Array.isArray(st.spire.terraformHand)) {
      st.spire.terraformHand = st.spire.terraformHand.filter((c) => c && validCardKinds.has(c.kind));
    }
    if (Array.isArray(st.spire.pendingShrineChoices)) {
      st.spire.pendingShrineChoices = st.spire.pendingShrineChoices.filter((c) => c && validCardKinds.has(c.kind));
      if (st.spire.pendingShrineChoices.length === 0) st.spire.pendingShrineChoices = undefined;
    }
    if (Array.isArray(st.spire.pendingSculptorChoices)) {
      st.spire.pendingSculptorChoices = st.spire.pendingSculptorChoices.filter((c) => c && validCardKinds.has(c.kind));
      if (st.spire.pendingSculptorChoices.length === 0) st.spire.pendingSculptorChoices = undefined;
    }
    st.spire.pendingCampfire = false;
    delete st.spire.pendingShrineChoices;
    delete st.spire.pendingEventId;
    delete st.spire.pendingSpire2EventId;
    if (Array.isArray(st.spire.graph)) {
      for (const node of st.spire.graph) {
        if (node && (node.kind === 'shrine' || node.kind === 'event' || node.kind === 'campfire')) {
          node.kind = 'shop';
          node.rewardLabel = '🛒 遺物・石板・修復黑市';
        }
      }
    }
  }
  if (Array.isArray(st.towers)) {
    for (const t of st.towers) {
      if (!t || !Array.isArray(t.elementSockets)) continue;
      const maxSlots = getTowerMaxElementSockets(t, st);
      while (t.elementSockets.length > maxSlots) {
        const popped = t.elementSockets.pop();
        if (popped) st.gemBag.push(popped);
      }
    }
  }

  // Enforce full Track B state invariants on restored save
  assertInvariants(st);
  return st;
}
