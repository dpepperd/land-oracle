// The owner's mailing street, from the two address lines on the county roll.
//
// Most Florida counties put the street on line 1 and any care-of text on line 2. Charlotte and Santa Rosa leave line 1
// empty and put the street on line 2, and other counties put "C/O NAME" on line 1 with the street on line 2.
// Rule: use line 1 unless it is blank or starts with a care-of marker; then use line 2 (and fall back to line 1 when line 2
// is blank, so a care-of-only address keeps showing what it showed before).

// Postgres regex (matched against upper(btrim(line1))). Kept in one place so SQL and JavaScript agree.
const CAREOF_PG = `^(C/O|%|ATTN|ATT:|CARE OF|DBA)`;
const CAREOF_JS = /^(C\/O|%|ATTN|ATT:|CARE OF|DBA)/;

/** SQL expression for the mailing street of the table alias `a` (needs own_addr1 and own_addr2). `a` is code, never user input. */
export function mailStreetSql(a: string): string {
  const alias = a.replace(/[^A-Za-z0-9_]/g, '');
  return `(CASE WHEN nullif(btrim(${alias}.own_addr1),'') IS NULL OR upper(btrim(${alias}.own_addr1)) ~ '${CAREOF_PG}'
   THEN COALESCE(nullif(btrim(${alias}.own_addr2),''), nullif(btrim(${alias}.own_addr1),''))
   ELSE btrim(${alias}.own_addr1) END)`;
}

/** Same rule for a row already in memory. Returns null when both lines are blank. */
export function mailStreetOf(line1: unknown, line2: unknown): string | null {
  const a1 = String(line1 ?? '').trim();
  const a2 = String(line2 ?? '').trim();
  if (!a1 || CAREOF_JS.test(a1.toUpperCase())) return a2 || a1 || null;
  return a1;
}
