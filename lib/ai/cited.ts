// Parcels the assistant's final answer actually cites, as [PARCEL_ID](parcel:PARCEL_KEY) links (see lib/ai/prompt.ts).
// The map shows these, not every parcel the assistant merely looked at while searching.
export function citedParcelKeys(text: string): string[] {
  const out: string[] = [];
  const re = /\]\(parcel:([^)\s]+)\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    let k = m[1];
    try { k = decodeURIComponent(k); } catch { /* keep raw */ }
    if (!out.includes(k)) out.push(k);
  }
  return out;
}
