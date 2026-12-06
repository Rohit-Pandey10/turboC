export interface FsNode {
  name: string;
  size: number | null;
  nodes: FsNode[] | null;
}

export interface DosConfig {
  dosboxConf: string;
  jsdosConf: {
    version: string;
  };
}

export interface InitFileEntry {
  path: string;
  contents: Uint8Array;
}

export type InitFsEntry = Uint8Array | InitFileEntry | DosConfig | string;
export type InitFs = InitFsEntry | InitFsEntry[];

export interface CommandInterfaceEvents {
  onStdout: (consumer: (message: string) => void) => void;
  onFrameSize: (consumer: (width: number, height: number) => void) => void;
  onFrame: (consumer: (rgb: Uint8Array | null, rgba: Uint8Array | null) => void) => void;
  onExit: (consumer: () => void) => void;
  onMessage: (consumer: (msgType: string, ...args: unknown[]) => void) => void;
}

export interface CommandInterface {
  config: () => Promise<DosConfig>;
  height: () => number;
  width: () => number;
  screenshot: () => Promise<ImageData>;
  pause: () => void;
  resume: () => void;
  mute: () => void;
  unmute: () => void;
  exit: () => Promise<void>;
  simulateKeyPress: (...keyCodes: number[]) => void;
  sendKeyEvent: (keyCode: number, pressed: boolean) => void;
  sendMouseMotion: (x: number, y: number) => void;
  sendMouseButton: (button: number, pressed: boolean) => void;
  persist: (onlyChanges?: boolean) => Promise<Uint8Array | null>;
  asyncifyStats: () => Promise<{
    messageReceived: number;
    sleepCount: number;
    sleepTime: number;
    cpuMetrics: { cpuUsed: number } | null;
  }>;
  events: () => CommandInterfaceEvents;
  fsTree: () => Promise<FsNode>;
  fsReadFile: (file: string) => Promise<Uint8Array>;
  fsWriteFile: (file: string, contents: ReadableStream<Uint8Array> | Uint8Array) => Promise<void>;
  fsDeleteFile: (file: string) => Promise<boolean>;
}

export type DosEventType =
  | "emu-ready"
  | "bnd-play"
  | "ci-ready"
  | "fullscreen-change";

export interface DosOptions {
  pathPrefix?: string;
  pathSuffix?: string;
  theme?: string;
  url?: string;
  dosboxConf?: string;
  jsdosConf?: { version: string };
  initFs?: InitFs;
  workerThread?: boolean;
  backend?: "dosbox" | "dosboxX";
  renderBackend?: "webgl" | "canvas";
  renderAspect?: "AsIs" | "1/1" | "5/4" | "4/3" | "16/10" | "16/9" | "Fit";
  imageRendering?: "pixelated" | "smooth";
  autoStart?: boolean;
  kiosk?: boolean;
  noCloud?: boolean;
  autoSave?: boolean;
  noCursor?: boolean;
  mouseCapture?: boolean;
  volume?: number;
  fsChanges?: {
    local?: boolean;
    urlToKey?: (url: string) => string | Promise<string>;
    pull?: (key: string) => Promise<Uint8Array | null>;
    push?: (key: string, bundle: Uint8Array) => Promise<void>;
  };
  onEvent?: (event: DosEventType, arg?: CommandInterface | boolean) => void;
}

export interface DosProps {
  getVersion: () => [string, string];
  setFullScreen: (fullScreen: boolean) => void;
  setPaused: (paused: boolean) => void;
  setVolume: (volume: number) => void;
  setImageRendering: (rendering: "pixelated" | "smooth") => void;
  setRenderAspect: (aspect: DosOptions["renderAspect"]) => void;
  save: () => Promise<boolean>;
  stop: () => Promise<void>;
}

declare global {
  interface Window {
    Dos?: (element: HTMLElement, options?: DosOptions) => DosProps;
  }
}

export {};
