import { describe, expect, it } from 'vitest';
import { SPIRE_DATA } from '../../src/core/data';
import {
  CHECKPOINT_AFFIX_IDS,
  CHECKPOINT_AFFIX_META,
  RUNIC_SLATE_IDS,
  RUNIC_SLATE_META,
  SPIRE_EVENTS,
  SPIRE_EVENT_IDS,
} from '../../src/core/simulation';
import rawSpireData from '../../src/data/spire.json';
import { SpireDataSchema } from '../../src/data/spire-schema';

describe('Spire M5-C: Data-driven spire.json & Zod schema validation', () => {
  it('validates src/data/spire.json cleanly against SpireDataSchema', () => {
    const parsed = SpireDataSchema.parse(rawSpireData);
    expect(Object.keys(parsed.runicSlates)).toHaveLength(10);
    expect(Object.keys(parsed.checkpointAffixes)).toHaveLength(5);
    expect(Object.keys(parsed.terrainCards)).toHaveLength(7);
    expect(Object.keys(parsed.events)).toHaveLength(10);
  });

  it('wires RUNIC_SLATE_META, CHECKPOINT_AFFIX_META, and SPIRE_EVENTS directly from SPIRE_DATA', () => {
    expect(RUNIC_SLATE_IDS).toHaveLength(10);
    for (const id of RUNIC_SLATE_IDS) {
      expect(RUNIC_SLATE_META[id]).toEqual(SPIRE_DATA.runicSlates[id]);
    }

    expect(CHECKPOINT_AFFIX_IDS).toHaveLength(5);
    for (const id of CHECKPOINT_AFFIX_IDS) {
      expect(CHECKPOINT_AFFIX_META[id]).toEqual(SPIRE_DATA.checkpointAffixes[id]);
    }

    expect(SPIRE_EVENT_IDS).toHaveLength(10);
    for (const ev of SPIRE_EVENTS) {
      const jsonEv = SPIRE_DATA.events[ev.id];
      expect(ev.icon).toBe(jsonEv.icon);
      expect(ev.title).toBe(jsonEv.title);
      expect(ev.description).toBe(jsonEv.description);
      expect(ev.choices.length).toBe(jsonEv.choices.length);
      ev.choices.forEach((ch, idx) => {
        expect(ch.label).toBe(jsonEv.choices[idx]!.label);
        expect(ch.detail).toBe(jsonEv.choices[idx]!.detail);
      });
    }
  });
});
