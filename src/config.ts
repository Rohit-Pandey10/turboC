import { TC_PROFILES, type TcProfile, type TcVersion } from "../shared/tc-profiles.mjs";

/**
 * Single configuration constant selecting the Turbo C IDE version/layout.
 * Swap between "tcpp30" (Turbo C++ 3.0) and "tc201" (Turbo C 2.01).
 */
export const TC_VERSION: TcVersion = "tcpp30";

/**
 * Optional BYO binary mode:
 * When true, visitors upload their own Turbo C++ 3.0 .zip archive on first visit
 * (stored locally in IndexedDB, never transmitted to any server).
 * Can be toggled directly here or via VITE_BYO_TURBO_C=true at build time.
 */
export const BYO_TURBO_C: boolean =
  import.meta.env.VITE_BYO_TURBO_C === "true" || false;

export const ACTIVE_PROFILE: TcProfile = TC_PROFILES[TC_VERSION];

export { TC_PROFILES, type TcProfile, type TcVersion };
