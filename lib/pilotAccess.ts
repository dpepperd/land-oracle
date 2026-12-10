// Who may use the Texas and North Carolina states, controlled by the environment variable PILOT_STATES_OPEN_TO:
//   (not set, or anything else)  admins only: exactly the behaviour before this existed
//   grants                       admins + accounts that hold an active admin grant (the brokerage pilot)
//   subscribers                  admins + grants + paying Scout and Pro accounts (active or in their free trial)
// Statewide is Florida only (owner decision 2026-12-10), so Statewide accounts are not included in any mode.
// Opening a state to an account is not the same as giving it every county: non-admins can only search the Texas / North Carolina counties
// they selected (they count toward the plan's county allowance, like Florida counties). See lib/stateCounties.ts.
import { GRANT_STATUS } from '@/lib/grants';

export type PilotAccessMode = 'admins' | 'grants' | 'subscribers';

export function pilotAccessMode(raw: string | undefined = process.env.PILOT_STATES_OPEN_TO): PilotAccessMode {
  const v = String(raw ?? '').trim().toLowerCase();
  return v === 'grants' ? 'grants' : v === 'subscribers' ? 'subscribers' : 'admins';
}

export function canUsePilotStates(
  e: { isAdmin: boolean; subscriptionStatus: string | null; tier?: string },
  mode: PilotAccessMode = pilotAccessMode(),
): boolean {
  if (e.isAdmin) return true;
  if (mode === 'admins') return false;
  if (e.subscriptionStatus === GRANT_STATUS) return true;
  return mode === 'subscribers' && (e.tier === 'scout' || e.tier === 'pro') && (e.subscriptionStatus === 'active' || e.subscriptionStatus === 'trialing');
}

/** True when ordinary paying customers can use Texas and North Carolina (changes the pricing wording). */
export const pilotOpenToSubscribers = (mode: PilotAccessMode = pilotAccessMode()): boolean => mode === 'subscribers';
