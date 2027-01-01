import en from '../../../public/i18n/en.json';
import fr from '../../../public/i18n/fr.json';

function keys(node: object, prefix = ''): string[] {
  return Object.entries(node).flatMap(([key, value]) =>
    typeof value === 'object' ? keys(value, `${prefix}${key}.`) : [`${prefix}${key}`],
  );
}

describe('translation files', () => {
  it('define exactly the same keys', () => {
    expect(keys(en).sort()).toEqual(keys(fr).sort());
  });
});
