// Parcel ID / address text search (the "contains" search). Two protections, shared by the Florida search, the Florida export and the pilot-state search:
//   1. a minimum length: a one or two character search matches hundreds of thousands of rows (measured: "1" in Duval took about 10 s and loaded the database);
//   2. LIKE wildcards typed by the user (% _ \) are taken literally, so "%" cannot be used to match everything.
export const MIN_SEARCH_TEXT = 3;

export const TEXT_TOO_SHORT = {
  error: 'text_too_short',
  message: `Type at least ${MIN_SEARCH_TEXT} characters to search by parcel ID or address.`,
};

/** Escapes LIKE wildcards so the text is matched literally. */
export const escapeLike = (s: string) => s.replace(/[\\%_]/g, '\\$&');

/** Trimmed search text, or null when it is empty (no text search). Throws nothing: check `tooShort` first. */
export const cleanSearchText = (raw: string | undefined | null): string | null => {
  const t = (raw ?? '').trim();
  return t.length > 0 ? t : null;
};

export const tooShort = (cleaned: string | null) => cleaned !== null && cleaned.length < MIN_SEARCH_TEXT;

/** The pattern to bind to an ILIKE: contains-match of the literal text. */
export const likePattern = (cleaned: string) => `%${escapeLike(cleaned)}%`;

// Address search. The situs field holds only the street line ("10695 ALLISON AVE"); the city and zip are separate columns.
// People type the whole address ("10695 Allison Ave, Hastings FL 32145"), which matched nothing. So an address search keeps only the
// house number and street name and drops the street type (Ave/Avenue/Street...), city, state and zip. Dropping the street type also
// makes "Avenue" and "Ave" match each other.
const STREET_TYPES = new Set([
  'ave', 'avenue', 'av', 'st', 'street', 'rd', 'road', 'dr', 'drive', 'ln', 'lane', 'blvd', 'boulevard', 'ct', 'court', 'cir', 'circle',
  'way', 'pl', 'place', 'ter', 'terrace', 'pkwy', 'parkway', 'hwy', 'highway', 'trl', 'trail', 'loop', 'run', 'path', 'pass', 'row', 'sq', 'square',
  'cv', 'cove', 'xing', 'crossing', 'bnd', 'bend', 'pt', 'point', 'aly', 'alley', 'expy', 'expressway', 'trce', 'trace', 'walk', 'ext', 'ridge', 'rdg',
]);

/** The street part of a typed address ("10695 allison"), or the text unchanged when it does not look like an address. */
export const streetPart = (cleaned: string): string => {
  const words = cleaned.toLowerCase().replace(/[,.#]/g, ' ').split(/\s+/).filter(Boolean);
  // Only a number-first address is trimmed; anything else (a street name alone, an owner mailing line) is searched as typed.
  if (words.length < 3 || !/^\d/.test(words[0])) return cleaned;
  // Stop at the first street type after the house number and at least one name word.
  for (let i = 2; i < words.length; i++) {
    if (STREET_TYPES.has(words[i])) return words.slice(0, i).join(' ');
  }
  // No street type typed ("10695 allison hastings"): drop an obvious trailing zip, state or "in <city>".
  const tail = words.slice(0, words.length);
  const inAt = tail.indexOf('in', 2);
  const cut = inAt > 0 ? tail.slice(0, inAt) : tail;
  while (cut.length > 2 && /^(\d{5}(-\d{4})?|fl|florida|tx|texas|nc|carolina|north)$/.test(cut[cut.length - 1])) cut.pop();
  return cut.join(' ');
};

/** The pattern to bind to an ILIKE for an address search: contains-match of the street part. */
export const addressPattern = (cleaned: string) => likePattern(streetPart(cleaned));
