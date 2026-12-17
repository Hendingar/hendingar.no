/**
 * The windows /statistikk sums over. Here rather than in stats.remote.ts because a remote module
 * may export only remote functions — the page needs RECENT_DAYS for its heading too.
 */

/** Weeks of history on the growth chart. */
export const GROWTH_WEEKS = 26;
/** The window for "what people look at", "from where" and "do they come back". */
export const RECENT_DAYS = 30;
/** The window for the weekday × hour grid: eight of each weekday. */
export const HEAT_DAYS = 56;
