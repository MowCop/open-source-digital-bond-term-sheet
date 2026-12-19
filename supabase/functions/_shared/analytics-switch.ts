/**
 * THE one switch for retiring the in-app bond checks in favour of the Analytics Service.
 * OFF (default): the old holiday/business-day, coupon-date, tenor and yield rules, the maturity-from-tenor
 * suggestion and Co-Pilot's checkCalendar keep running, and service results show alongside them.
 * ON: those rules stop and the service is the only source. Switch on only after the live service has been
 * compared with the old checks on real deals. The rules it turns off are listed in
 * reference/deal-checker-capabilities.md. Pure: shared by the browser and the edge functions.
 */
export const ANALYTICS_AUTHORITATIVE = false;

let current = ANALYTICS_AUTHORITATIVE;
export const analyticsAuthoritative = (): boolean => current;
/** Tests only: try both positions of the switch. Call with no argument to restore the default. */
export const setAnalyticsAuthoritative = (on: boolean = ANALYTICS_AUTHORITATIVE): void => { current = on; };
