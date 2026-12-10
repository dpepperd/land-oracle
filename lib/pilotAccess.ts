// Who may use the Texas and North Carolina pilot states.
// Default: admins only (exactly the behaviour before this file existed). Setting the environment variable
// PILOT_STATES_OPEN_TO=grants also lets accounts that hold an active admin grant (the brokerage pilot) use them.
// Paying plans are NOT included: how Texas and North Carolina are priced is still an owner decision.
import { GRANT_STATUS } from '@/lib/grants';

export type PilotAccessMode = 'admins' | 'grants';

export function pilotAccessMode(raw: string | undefined = process.env.PILOT_STATES_OPEN_TO): PilotAccessMode {
  return String(raw ?? '').trim().toLowerCase() === 'grants' ? 'grants' : 'admins';
}

export function canUsePilotStates(
  e: { isAdmin: boolean; subscriptionStatus: string | null },
  mode: PilotAccessMode = pilotAccessMode(),
): boolean {
  if (e.isAdmin) return true;
  return mode === 'grants' && e.subscriptionStatus === GRANT_STATUS;
}
