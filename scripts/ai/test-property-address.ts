// Property address display: the pure wording rules, then the real SQL against Baker County rows (read only).
//   npx tsx scripts/ai/test-property-address.ts
import path from 'path';
import dotenv from 'dotenv';
dotenv.config({ path: path.join(__dirname, '..', '..', '.env.local'), quiet: true } as any);

const results: string[] = [];
const check = (name: string, ok: boolean, detail = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail}`);

(async () => {
  const { propertyAddressSql, addressNoNumberSql, describeAddress, mapLinkFor } = await import('../../lib/propertyAddress');

  // ---- wording
  check('full address, with number: no note', JSON.stringify(describeAddress('12 MAIN ST, GLEN ST MARY, FL 32040', false)) === '{"text":"12 MAIN ST, GLEN ST MARY, FL 32040","note":null}');
  check('street only: shows address and the no-number note', describeAddress('NOAH DAVIS RD, GLEN ST MARY, FL 32040', true).note === 'No house number on the tax roll');
  check('empty or null: says there is no address on the roll', describeAddress(null, false).text === 'No address on the tax roll' && describeAddress('  ', null).text === 'No address on the tax roll');

  // ---- map link
  const ml = mapLinkFor(30.2, -82.3);
  check('map link built from coordinates', ml?.url === 'https://www.google.com/maps/search/?api=1&query=30.200000,-82.300000' && ml.label === '30.200000, -82.300000', JSON.stringify(ml));
  check('map link accepts numeric strings', mapLinkFor('30.2', '-82.3') !== null);
  check('map link omitted for missing/invalid points', mapLinkFor(null, -82) === null && mapLinkFor(undefined, undefined) === null && mapLinkFor('', '') === null && mapLinkFor('x', 1) === null && mapLinkFor(95, 10) === null);

  // ---- real SQL
  const { default: pool } = await import('../../lib/db');
  try {
    const q = (where: string) => pool.query(
      `SELECT p.parcel_id, p.phy_addr1, p.own_addr1, ${propertyAddressSql()} AS property_address, ${addressNoNumberSql()} AS address_no_number
         FROM parcels_current_all p WHERE p.county ILIKE 'baker' AND ${where} LIMIT 1`);

    const noah = (await q(`p.parcel_id = '083S21000000000026'`)).rows[0];
    check('the Baker parcel from the screenshot shows street, city and zip', noah?.property_address === 'NOAH DAVIS RD, GLEN ST MARY, FL 32040', JSON.stringify(noah?.property_address));
    check('...and is flagged as having no house number', noah?.address_no_number === true);

    const numbered = (await q(`p.phy_addr1 ~ '^[0-9]' AND p.phy_city IS NOT NULL`)).rows[0];
    check('a numbered address is complete and not flagged', !!numbered?.property_address && /, FL/.test(numbered.property_address) && numbered.address_no_number === false, JSON.stringify(numbered?.property_address));

    const blank = (await q(`NULLIF(btrim(p.phy_addr1),'') IS NULL AND NULLIF(btrim(p.phy_city),'') IS NULL AND NULLIF(btrim(p.own_addr1),'') IS NOT NULL`)).rows[0];
    check('no property address: shows nothing, NOT the owner mailing address', blank ? blank.property_address === null && blank.address_no_number === false : true, blank ? JSON.stringify({ own: blank.own_addr1, shown: blank.property_address }) : 'no such Baker row (skipped)');
  } finally {
    await pool.end();
  }

  console.log(results.join('\n'));
  const failed = results.filter((r) => r.startsWith('FAIL')).length;
  console.log(failed ? `\n${failed} FAILED` : `\nall ${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
