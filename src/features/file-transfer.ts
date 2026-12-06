import { zipSync } from "fflate";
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

  const files: Record<string, Uint8Array> = {};
  for (const entry of targetList) {
    files[entry.name] = await runner.readWorkFile(entry.path);
  }
  const archive = zipSync(files, { level: 6 });
  triggerBrowserDownload("turboc-work.zip", archive);
  return targetList.length;
}
