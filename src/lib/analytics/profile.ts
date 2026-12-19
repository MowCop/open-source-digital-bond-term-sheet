import type { ProfileId } from './types';
import { PROFILES } from './types';

/**
 * The DTS does not choose a profile: it sends issuer segment, currency and the covered-bond flag, and the
 * Analytics Service picks the default (its `segment_map`). Only a banker's override is sent as `profile_id`.
 */
export function chooseProfile(override?: string | null): ProfileId | null {
  return PROFILES.some(p => p.id === override) ? (override as ProfileId) : null;
}
/** The service's 422 for a segment and currency it has no default for: show the profile picker, never guess. */
export const isNoDefaultProfile = (detail: string | null | undefined) => /no default profile/i.test(String(detail ?? ''));
