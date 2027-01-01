import { describe, expect, it } from 'vitest';
import { type Anomaly, anomalyId, assess } from './index.js';

const error: Anomaly = { code: 'attributes.overspent', severity: 'error' };
const warning: Anomaly = { code: 'edge.requirement', severity: 'warning' };

describe('assess', () => {
  it('declares a character without anomaly compliant and exportable', () => {
    expect(assess('pc', [])).toEqual({ status: 'compliant', exportable: true, anomalies: [] });
  });

  it('blocks the export of a player character with an error', () => {
    expect(assess('pc', [error])).toMatchObject({ status: 'non-compliant', exportable: false });
  });

  it('keeps a player character with only warnings exportable', () => {
    expect(assess('pc', [warning])).toMatchObject({ status: 'compliant', exportable: true });
  });

  it('only ever warns about a non player character', () => {
    expect(assess('npc', [error])).toEqual({
      status: 'compliant',
      exportable: true,
      anomalies: [{ ...error, severity: 'warning' }],
    });
  });
});

describe('waivers', () => {
  const missing = (points: number): Anomaly => ({ code: 'budget.overspent', severity: 'error', params: { points } });

  it('still blocks while an error is not waived', () => {
    const result = assess('pc', [missing(1), error], [anomalyId(missing(1))]);

    expect(result).toMatchObject({ status: 'non-compliant', exportable: false });
  });

  it('no longer covers a gap which has changed', () => {
    expect(assess('pc', [missing(3)], [anomalyId(missing(1))]).exportable).toBe(false);
  });

  it('names apart the same code about two elements', () => {
    const banned = (ref: string): Anomaly => ({ code: 'element.banned', severity: 'error', params: { ref } });

    expect(anomalyId(banned('edge:a'))).not.toBe(anomalyId(banned('edge:b')));
  });
});

describe('export of an unfinished sheet', () => {
  const unspent = { code: 'skills.unspent', severity: 'warning' as const, params: { points: 2 } };

  it('is refused for a player character, even without any broken rule', () => {
    expect(assess('pc', [unspent])).toMatchObject({ status: 'compliant', exportable: false });
  });

  it('never blocks a non-player character', () => {
    expect(assess('npc', [unspent]).exportable).toBe(true);
  });
});
