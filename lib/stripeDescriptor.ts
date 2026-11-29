// The text that follows the account's statement-descriptor prefix on a customer's card statement: "FTN ORACLE* LANDORACLE".
// The prefix ("FTN ORACLE") is set in the Stripe Dashboard for the whole account. This is Land Oracle's own part of it.
// Stripe rules: letters, numbers and spaces only, no < > \ ' " *, and prefix + "* " + suffix must fit in 22 characters
// (with the 10-character prefix that leaves exactly 10 for the suffix, so "LANDORACLE" fits and must not get longer).
const DEFAULT_SUFFIX = 'LANDORACLE';

export function descriptorSuffix(raw: string | undefined = process.env.STRIPE_DESCRIPTOR_SUFFIX): string {
  const v = (raw ?? '').trim().toUpperCase();
  return /^[A-Z0-9 ]{1,10}$/.test(v) ? v : DEFAULT_SUFFIX;
}
