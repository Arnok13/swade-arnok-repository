import en from '../../../public/i18n/en.json';
import fr from '../../../public/i18n/fr.json';

function keys(node: object, prefix = ''): string[] {
  return Object.entries(node).flatMap(([key, value]) =>
    typeof value === 'object' ? keys(value, `${prefix}${key}.`) : [`${prefix}${key}`],
  );
}

const ENGINE_CODES = [
  'ancestry.missing', 'heritage.missing', 'heritage.not-offered', 'element.unknown', 'element.banned', 'element.duplicate',
  'attribute.die-invalid', 'skill.die-invalid', 'hindrance.severity', 'hindrances.unused', 'budget.overspent',
  'attributes.unspent', 'skills.unspent', 'edges.unused', 'power.no-arcane-background', 'power.rank',
  'power.not-available', 'power.package-incomplete', 'power.count-unknown', 'power.count-exceeded', 'power.count-unused',
  'requirement.rank', 'requirement.attribute', 'requirement.skill', 'requirement.edge', 'requirement.hindrance',
  'requirement.power', 'requirement.any', 'requirement.manual', 'ability.not-allowed',
  'advance.pending', 'advance.skill-below', 'advance.skill-not-below', 'advance.same-skill', 'advance.attribute-limit',
  'advance.die-max', 'advance.hindrance-missing', 'advance.background-edge',
];

describe('translation files', () => {
  it('define exactly the same keys', () => {
    expect(keys(en).sort()).toEqual(keys(fr).sort());
  });

  it('explain every anomaly of the rules engine', () => {
    expect(keys(fr)).toEqual(expect.arrayContaining(ENGINE_CODES.map((code) => `anomalies.${code}`)));
  });
});
