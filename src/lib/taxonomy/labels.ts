/**
 * Display labels for BDT codes. Display only: stored state and BDT XML keep the codes.
 * Pure — no imports, safe for the portable taxonomy library.
 */
const AGENCY_LABELS: Record<string, string> = { MOODYS: "Moody's", SNPG: 'S&P', FITCH: 'Fitch', DBRS: 'DBRS Morningstar', SCOPE: 'Scope' };
const ROLE_OVERRIDES: Record<string, string> = { CSD_ICSD: 'CSD / ICSD', JOINT_BOOKRUNNER: 'Joint bookrunner', CO_MANAGER: 'Co-manager' };

const sentence = (code: string) => { const s = code.replace(/_/g, ' ').toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); };

export const agencyLabel = (code: string) => AGENCY_LABELS[code] ?? code;
/** STABLE → stable */
export const outlookLabel = (code: string) => (code ? code.replace(/_/g, ' ').toLowerCase() : '');
/** JOINT_BOOKRUNNER → Joint bookrunner, ISSUER → Issuer */
export const roleLabel = (code: string) => ROLE_OVERRIDES[code] ?? sentence(code);

export interface RatingRow { RatingAgency: string; RatingValue?: string; RatingOutlook?: string }
export const ratingLabel = (r: RatingRow) => [agencyLabel(r.RatingAgency), r.RatingValue, r.RatingOutlook ? outlookLabel(r.RatingOutlook) : ''].filter(Boolean).join(' ');
export const ratingsLabel = (rows: RatingRow[]) => rows.map(ratingLabel).join(', ');
