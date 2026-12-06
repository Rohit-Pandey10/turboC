import { zipSync } from "fflate";
import {
  MAX_WORK_FILES,
  MAX_WORK_TOTAL_BYTES,
  WorkspaceQuotaError,
} from "../../shared/security-limits.mjs";
import type { WorkFileEntry, TurboCRunner } from "../emulator/runner";

export function triggerBrowserDownload(filename: string, bytes: Uint8Array): void {
  const copy = new Uint8Array(bytes);
  const blob = new Blob([copy], { type: "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadSingleWorkFile(
  runner: TurboCRunner,
  entry: WorkFileEntry
): Promise<void> {
  const bytes = await runner.readWorkFile(entry.path);
  triggerBrowserDownload(entry.name, bytes);
}

export async function downloadAllSourceFilesZip(
  runner: TurboCRunner,
  entries: WorkFileEntry[]
): Promise<number> {
  const sources = entries.filter((e) => e.isSource);
  const targetList = sources.length > 0 ? sources : entries;
  if (targetList.length === 0) return 0;
  if (targetList.length > MAX_WORK_FILES) {
    throw new WorkspaceQuotaError(`Cannot archive more than ${MAX_WORK_FILES} files.`);
  }

  const files: Record<string, Uint8Array> = {};
  let totalBytes = 0;
  for (const entry of targetList) {
    const bytes = await runner.readWorkFile(entry.path);
    totalBytes += bytes.byteLength;
    if (totalBytes > MAX_WORK_TOTAL_BYTES) {
      throw new WorkspaceQuotaError("Archive exceeds 10 MB workspace download cap.");
    }
    files[entry.name] = bytes;
  }
  const archive = zipSync(files, { level: 6 });
  triggerBrowserDownload("turboc-work.zip", archive);
  return targetList.length;
}
