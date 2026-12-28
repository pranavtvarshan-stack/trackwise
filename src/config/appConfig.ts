// eslint-disable-next-line @typescript-eslint/no-explicit-any
const env = ((import.meta as any).env ?? {}) as Record<string, string | undefined>;

export const APP_NAME = 'TrackWise Pro';

/** Shown on the legal pages. Override with VITE_SUPPORT_EMAIL. */
export const SUPPORT_EMAIL = env.VITE_SUPPORT_EMAIL?.trim() || 'support@trackwise.app';

export const LEGAL_EFFECTIVE_DATE = 'December 29, 2026';

/** Google asks apps that use its data to say that they follow this policy. */
export const GOOGLE_DATA_POLICY_URL = 'https://developers.google.com/terms/api-services-user-data-policy';

export const GOOGLE_PERMISSIONS_URL = 'https://myaccount.google.com/permissions';
