import { describe, expect, it } from 'vitest';
import { assess, type Anomaly } from './index.js';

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
