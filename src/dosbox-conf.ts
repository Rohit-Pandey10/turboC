import { generateDosboxConf } from "../shared/tc-profiles.mjs";
import { TC_VERSION } from "./config";

export function buildActiveDosboxConf(openFile: string | null = null): string {
  return generateDosboxConf(TC_VERSION, openFile);
}
