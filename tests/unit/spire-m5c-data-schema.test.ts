import { describe, expect, it } from 'vitest';
import { SPIRE_DATA } from '../../src/core/data';
import { RUNIC_SLATE_IDS, RUNIC_SLATE_META } from '../../src/core/simulation';
import rawSpireData from '../../src/data/spire.json';
import { SpireDataSchema } from '../../src/data/spire-schema';

describe('Spire M5-C: Data-driven spire.json & Zod schema validation', () => {
  it('validates src/data/spire.json cleanly against SpireDataSchema', () => {
    const parsed = SpireDataSchema.parse(rawSpireData);
    expect(Object.keys(parsed.runicSlates)).toHaveLength(11);
    expect(Object.keys(parsed.terrainCards)).toHaveLength(3);
    expect(Object.keys(parsed.events)).toHaveLength(10);
  });

  it('wires RUNIC_SLATE_META directly from SPIRE_DATA', () => {
    expect(RUNIC_SLATE_IDS).toHaveLength(11);
    for (const id of RUNIC_SLATE_IDS) {
      expect(RUNIC_SLATE_META[id]).toEqual(SPIRE_DATA.runicSlates[id]);
    }
  });
});
