import { TC_PROFILES, type TcProfile, type TcVersion } from "../shared/tc-profiles.mjs";

/**
 * Single configuration constant selecting the active Turbo C distribution layout.
 * - "tcpp101": Official Borland Antique Software Turbo C++ 1.01 (default)
 * - "tcpp30":  Borland Turbo C++ 3.0
 * - "tc201":   Borland Antique Software Turbo C 2.01
 */
export const TC_VERSION: TcVersion = "tcpp101";

/**
 * Optional BYO binary mode:
 * When true, visitors upload their own Turbo C .zip archive on first visit
 * (stored locally in IndexedDB, never transmitted to any server).
 * Can be toggled directly here or via VITE_BYO_TURBO_C=true at build time.
 */
export const BYO_TURBO_C: boolean =
  import.meta.env.VITE_BYO_TURBO_C === "true" || false;

export const ACTIVE_PROFILE: TcProfile = TC_PROFILES[TC_VERSION];

export { TC_PROFILES, type TcProfile, type TcVersion };
