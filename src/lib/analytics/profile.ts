import type { BdtState } from '../bdt-bridge';
import type { ProfileId } from './types';
import { PROFILES } from './types';

const CCY = 'IssuanceDataGroup/Issuance/SpecifiedCurrency';
const SEC = 'IssuanceDataGroup/Issuance/SellingRestrictions/SEC_Registered';
const SSA_TYPES = new Set(['SUPRANATIONAL', 'SOVEREIGN', 'NATIONAL']);
const yes = (v: unknown) => /^(true|1|y|yes)$/i.test(String(v ?? '').trim());

/** Profile from currency and market. Null = no automatic profile: the banker chooses, nothing is calculated. */
export function autoProfile(state: Pick<BdtState, 'f' | 'parties'>): ProfileId | null {
  const ccy = String(state.f[CCY] ?? '').trim().toUpperCase();
  if (ccy === 'EUR') return 'EUR-EUROBOND';
  if (ccy === 'GBP') return 'GBP-EUROBOND';
  if (ccy !== 'USD') return null;
  const issuer = (state.parties ?? []).find(p => (p.Roles ?? []).includes('ISSUER'));
  if (issuer && SSA_TYPES.has(String(issuer.PartyType ?? '').toUpperCase())) return 'USD-SSA';
  if (yes(state.f[SEC])) return 'USD-SEC-CORP';
  return null;
}
/** A banker's override always wins over the automatic choice. */
export function chooseProfile(state: Pick<BdtState, 'f' | 'parties'>, override?: string | null): ProfileId | null {
  return PROFILES.some(p => p.id === override) ? (override as ProfileId) : autoProfile(state);
}
