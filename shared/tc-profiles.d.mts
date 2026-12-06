export type TcVersion = "tcpp30" | "tc201";

export interface TcProfile {
  id: TcVersion;
  label: string;
  bundleFile: string;
  bundleUrl: string;
  tcRoot: string;
  binDir: string;
  exePath: string;
  includeDir: string;
  libDir: string;
  bgiDir: string;
  workDir: string;
}

export declare const TC_PROFILES: Record<TcVersion, TcProfile>;

export declare function generateDosboxConf(
  profileId: TcVersion,
  openFile?: string | null
): string;
