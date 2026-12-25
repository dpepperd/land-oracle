// Hawaii pilot search (admin-only): the shared pilot search configured for Hawaii. Reads public.parcels_hi_current.
// Hawaii has no sale dates or prices, so the no-sale filter is ignored. Land-use groups come from parcels_hi_cat (county tax class), see migration 025.
import type { NextResponse } from 'next/server';
import type { z } from 'zod';
import { searchPilot, exportPilot, type PilotConfig } from '@/lib/pilotSearch';
import { hiCountyCode, HI_CREDIT } from '@/lib/hiStates';
import type { searchSchema } from '@/lib/validation';

const HI: PilotConfig = { state: 'HI', label: 'Hawaii', view: 'parcels_hi_current', countyCode: hiCountyCode, credit: HI_CREDIT, hasSaleDate: false, hasUseCat: true, hasCondoMaster: true };

export const searchHi = (body: z.infer<typeof searchSchema>, userId: string): Promise<NextResponse> => searchPilot(HI, body, userId);
export const exportHi = (body: Parameters<typeof exportPilot>[1], userId: string): Promise<NextResponse> => exportPilot(HI, body, userId);
