import { signal } from "nsh";
import { AlertDialog } from "nsh/base";
import { setLocale } from "nsh/i18n";
import {
  checkForPackage,
  downloadPackage,
  promptForUpdate,
  restartToPackage,
  runningPackage,
  type PackageUpdate,
} from "nsh/updater";
import {
  SubraConfig,
  SubraDownloader,
  SubraLibrary,
  SubraSpeech,
  SubraSystem,
  SubraTranslate,
} from "subra/native";
import { activeLocale, errorText, t } from "./i18n";
import { setActiveTheme } from "./theme";
import {
  summarizeVideoSubtitles,
  translateSubtitles,
} from "./translator";
import {
  type AiProviderConfig,
  type ComponentStatus,
  DEFAULT_PROVIDERS,
  DEFAULT_SETTINGS,
  type NavRoute,
  type SubtitleCue,
  type VideoItem,
  type SubraSettings,
} from "./types";

function loadDownloadedModelsSync(): string[] {
  try {
    const raw = SubraSpeech.listDownloadedModels();
    const parsed = JSON.parse(raw) as string[];
    if (Array.isArray(parsed)) return parsed;
  } catch {
    // Fallback
  }
  return DEFAULT_SETTINGS.downloadedWhisperModels;
}

function loadCacheStatsSync(): { sentences: number; bytes: number } {
  try {
    const raw = SubraTranslate.cacheStats();
    const parsed = JSON.parse(raw) as { sentences: number; bytes: number };
    if (parsed && typeof parsed.sentences === "number") return parsed;
  } catch {
    // Fallback
  }
  return { sentences: 0, bytes: 0 };
}

function loadInitialSettings(): SubraSettings {
  const realModels = loadDownloadedModelsSync();
  const realCache = loadCacheStatsSync();

  let base: SubraSettings = {
    ...DEFAULT_SETTINGS,
    libraryPath: SubraConfig.defaultLibraryPath() || DEFAULT_SETTINGS.libraryPath,
  };

  try {
    const raw = SubraConfig.loadSettings();
    if (raw && raw.trim().length > 0) {
      const parsed = JSON.parse(raw) as Partial<SubraSettings>;
      base = {
        ...base,
        ...parsed,
        providers:
          Array.isArray(parsed.providers) && parsed.providers.length > 0
            ? parsed.providers
            : DEFAULT_PROVIDERS,
      };
    }
  } catch {
    // Fall back to defaults on malformed config
  }

  return {
    ...base,
    appVersion: DEFAULT_SETTINGS.appVersion,
    downloadedWhisperModels: realModels,
    selectedWhisperModel: realModels.includes(base.selectedWhisperModel)
      ? base.selectedWhisperModel
      : (realModels[0] ?? base.selectedWhisperModel),
    cachedSentences: realCache.sentences,
    cachedBytes: realCache.bytes,
  };
}

export const currentPlatform: string = (() => {
  try {
    return SubraSystem.platform() || "macos";
  } catch {
    return "macos";
  }
})();

export const fileManagerLabel =
  currentPlatform === "windows"
    ? "Explorer"
    : currentPlatform === "linux"
      ? "Files"
      : "Finder";

const FALLBACK_COMPONENTS: ComponentStatus[] = [
  { id: "yt-dlp", name: "yt-dlp", description: "Downloads videos and subtitles from YouTube & X", version: "Checking...", source: "Pending", installed: true, required: true },
  { id: "ffmpeg", name: "FFmpeg", description: "Extracts covers, media metadata, and 16kHz audio", version: "Checking...", source: "Pending", installed: true, required: true },
  { id: "whisper-cli", name: "whisper-cli", description: "Runs local speech recognition", version: "Checking...", source: "Pending", installed: true, required: true },
  { id: "whisper-model", name: "Whisper Model", description: "Local GGML speech recognition model", version: "Checking...", source: "Pending", installed: true, required: true },
];

function parseDetectedComponents(raw: string): ComponentStatus[] {
  try {
    const parsed = JSON.parse(raw) as ComponentStatus[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // Fallback
  }
  return [
    { id: "yt-dlp", name: "yt-dlp", description: "Downloads videos and subtitles from YouTube & X", version: "Not installed", source: "Missing", installed: false, required: true },
    { id: "ffmpeg", name: "FFmpeg", description: "Extracts covers, media metadata, and 16kHz audio", version: "Not installed", source: "Missing", installed: false, required: true },
    { id: "whisper-cli", name: "whisper-cli", description: "Runs local speech recognition", version: "Not installed", source: "Missing", installed: false, required: true },
    { id: "whisper-model", name: "Whisper Model", description: "Local GGML speech recognition model", version: "Not downloaded", source: "Missing", installed: false, required: true },
  ];
}

function scanLibrarySync(libraryPath: string): VideoItem[] {
  try {
    const raw = SubraLibrary.scanLibrary(libraryPath);
    const parsed = JSON.parse(raw) as VideoItem[];
    if (Array.isArray(parsed)) {
      return parsed;
    }
  } catch {
    // Ignore scan failure
  }
  return [];
}

const initialSettings = loadInitialSettings();
const initialVideos = scanLibrarySync(initialSettings.libraryPath);

function syncNativeLocale(appLanguage: string) {
  try {
    setLocale(appLanguage === "system" ? null : appLanguage);
  } catch {
    // Ignore in environments without native i18n
  }
}

syncNativeLocale(initialSettings.appLanguage);
setActiveTheme(initialSettings.appTheme);

export const activeRoute = signal<NavRoute>("all-videos");
export const settings = signal<SubraSettings>({
  ...initialSettings,
  videoCount: initialVideos.length,
});
export const videos = signal<VideoItem[]>(initialVideos);
export const activeVideoId = signal<string | null>(null);
export const activeSubtitles = signal<SubtitleCue[]>([]);
export const activeSummary = signal<string>("");
export const importingVideos = signal<boolean>(false);
export const summarizingVideoId = signal<string | null>(null);
export interface TranscribeProgressState {
  active: boolean;
  videoId: string;
  stage: string;
  percent: number;
  segments: number;
  latestLine: string;
  liveCues?: SubtitleCue[];
}

export const downloadingModelId = signal<string | null>(null);
export const transcribingVideoId = signal<string | null>(null);
export const transcribeProgress = signal<TranscribeProgressState | null>(null);
export const translatingProgress = signal<{ done: number; total: number } | null>(null);
export interface DownloadProgressState {
  active: boolean;
  url: string;
  stage: string;
  percent: number;
  speed: string;
  eta: string;
}

export const downloadingUrl = signal<string | null>(null);
export const downloadProgress = signal<DownloadProgressState | null>(null);
export const installingComponentId = signal<string | null>(null);
export const setupBatchRunning = signal(false);
export const setupBatchProgress = signal<{ current: number; total: number; name: string } | null>(null);
export const componentInstallErrors = signal<Record<string, string>>({});
export const modelDownloadError = signal<string>("");
export const modelDownloadBytes = signal<number>(0);
export const dismissedSetupBanner = signal<boolean>(false);
export const components = signal<ComponentStatus[]>(FALLBACK_COMPONENTS);
export type ToastTone = "info" | "success" | "warning" | "error";

export interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
  status: "starting" | "present" | "ending";
}

export const statusToast = signal<string>("");
export const toasts = signal<ToastItem[]>([]);
export const toastStackExpanded = signal<boolean>(false);

// OTA Hot-Update & Native App Update state
export const checkingUpdates = signal<boolean>(false);
export const availableHotUpdate = signal<PackageUpdate | null>(null);
export const downloadingHotUpdate = signal<boolean>(false);
export const hotUpdateProgress = signal<number>(0);
export const hotUpdateReady = signal<boolean>(false);

export function currentDisplayVersion(): string {
  try {
    const pkg = runningPackage();
    if (pkg) {
      return `${pkg.version} (build ${pkg.build})`;
    }
  } catch {
    // Ignore outside packaged runtimes
  }
  return settings().appVersion;
}

export async function applyDownloadedHotUpdate() {
  try {
    await restartToPackage();
  } catch (err) {
    showToast(t("toast.updateCheckFailed", { error: errorText(err) }), "error");
  }
}

export async function checkForAllUpdates(quiet = false) {
  if (checkingUpdates() || downloadingHotUpdate()) return;
  checkingUpdates.set(true);
  try {
    const localeTag = activeLocale();
    let pkg: PackageUpdate | null = null;
    try {
      pkg = await checkForPackage({ locale: localeTag });
    } catch {
      pkg = null;
    }

    if (pkg) {
      availableHotUpdate.set(pkg);
      downloadingHotUpdate.set(true);
      hotUpdateProgress.set(0);
      if (!quiet) {
        showToast(
          t("toast.hotUpdateDownloading", { version: `v${pkg.version}` }),
          "info",
        );
      }
      await downloadPackage((p) => {
        if (p.total && p.total > 0) {
          hotUpdateProgress.set(
            Math.min(100, Math.round((p.received / p.total) * 100)),
          );
        }
      });
      downloadingHotUpdate.set(false);
      hotUpdateReady.set(true);
      showToast(
        t("toast.hotUpdateReady", { version: `v${pkg.version}` }),
        "success",
      );
      return;
    }

    // No hot-update package newer than current build; check native shell update
    await promptForUpdate({ locale: localeTag, quiet });
    if (!quiet) {
      showToast(
        t("toast.upToDate", { version: currentDisplayVersion() }),
        "success",
      );
    }
  } catch (err) {
    downloadingHotUpdate.set(false);
    if (!quiet) {
      showToast(
        t("toast.updateCheckFailed", { error: errorText(err) }),
        "error",
      );
    }
  } finally {
    checkingUpdates.set(false);
  }
}

// Quiet background OTA check shortly after startup when autoCheckUpdates is enabled
if (initialSettings.autoCheckUpdates) {
  setTimeout(() => {
    void checkForAllUpdates(true);
  }, 3500);
}

// Kick off non-blocking component detection after initial render
void (async () => {
  try {
    const raw = await SubraSystem.detectComponentsAsync();
    components.set(parseDetectedComponents(raw));
  } catch {
    // Keep fallback in headless/web test environments
  }
})();

export function missingComponents(): ComponentStatus[] {
  return components().filter((c) => c.required !== false && !c.installed);
}

let nextToastId = 1;
const toastTimers = new Map<number, ReturnType<typeof setTimeout>>();

function inferToastTone(message: string): ToastTone {
  const lower = message.toLowerCase();
  if (
    lower.includes("failed") ||
    lower.includes("error") ||
    lower.includes("could not") ||
    message.includes("失败") ||
    message.includes("出错") ||
    message.includes("无法") ||
    message.includes("失敗") ||
    message.includes("できません")
  ) {
    return "error";
  }
  if (
    lower.includes("partial") ||
    lower.includes("incomplete") ||
    lower.includes("cancel") ||
    lower.includes("already") ||
    lower.includes("wait for") ||
    lower.includes("missing") ||
    message.includes("部分") ||
    message.includes("未完成") ||
    message.includes("取消") ||
    message.includes("停止") ||
    message.includes("正在") ||
    message.includes("请先") ||
    message.includes("缺少")
  ) {
    return "warning";
  }
  if (
    lower.includes("ready") ||
    lower.includes("saved") ||
    lower.includes("installed") ||
    lower.includes("downloaded") ||
    lower.includes("translated") ||
    lower.includes("transcribed") ||
    lower.includes("exported") ||
    lower.includes("imported") ||
    lower.includes("complete") ||
    lower.includes("synced") ||
    message.includes("就绪") ||
    message.includes("已保存") ||
    message.includes("已安装") ||
    message.includes("已下载") ||
    message.includes("已翻译") ||
    message.includes("已完成") ||
    message.includes("已导出") ||
    message.includes("已导入") ||
    message.includes("已同步") ||
    message.includes("已恢复") ||
    message.includes("已清空") ||
    message.includes("已复制")
  ) {
    return "success";
  }
  return "info";
}

function scheduleToastAutoDismiss(id: number, durationMs = 3600) {
  const existing = toastTimers.get(id);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    toastTimers.delete(id);
    if (toastStackExpanded()) {
      scheduleToastAutoDismiss(id, 1500);
      return;
    }
    dismissToast(id);
  }, durationMs);
  toastTimers.set(id, timer);
}

export function dismissToast(id: number) {
  const existing = toastTimers.get(id);
  if (existing) {
    clearTimeout(existing);
    toastTimers.delete(id);
  }
  const current = toasts();
  const target = current.find((t) => t.id === id);
  if (!target || target.status === "ending") return;

  toasts.set(
    current.map((t) => (t.id === id ? { ...t, status: "ending" } : t)),
  );
  setTimeout(() => {
    const remaining = toasts().filter((t) => t.id !== id);
    toasts.set(remaining);
    if (remaining.length === 0) {
      statusToast.set("");
    }
  }, 220);
}

export function dismissNewestToast() {
  const list = toasts();
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].status !== "ending") {
      dismissToast(list[i].id);
      return;
    }
  }
}

export function showToast(message: string, tone?: ToastTone) {
  statusToast.set(message);
  const resolvedTone = tone ?? inferToastTone(message);
  const durationMs = resolvedTone === "error" ? 5000 : 3600;

  // Refresh existing identical toast instead of stacking duplicates
  const existing = toasts().find(
    (item) => item.message === message && item.status !== "ending",
  );
  if (existing) {
    scheduleToastAutoDismiss(existing.id, durationMs);
    return;
  }

  const id = nextToastId++;
  const item: ToastItem = {
    id,
    message,
    tone: resolvedTone,
    status: "starting",
  };
  const next = [...toasts().slice(-4), item];
  toasts.set(next);

  setTimeout(() => {
    toasts.set(
      toasts().map((t) =>
        t.id === id && t.status === "starting" ? { ...t, status: "present" } : t,
      ),
    );
  }, 16);

  scheduleToastAutoDismiss(id, durationMs);
}

let saveSettingsTimer: ReturnType<typeof setTimeout> | null = null;

function persistSettingsNow(next: SubraSettings) {
  try {
    SubraConfig.saveSettings(JSON.stringify(next, null, 2));
  } catch {
    // Ignore write failures in headless test environments
  }
}

export function updateSettings(patch: Partial<SubraSettings>) {
  const next: SubraSettings = { ...settings(), ...patch };
  settings.set(next);
  if (patch.appLanguage !== undefined) {
    syncNativeLocale(patch.appLanguage);
  }
  if (patch.appTheme !== undefined) {
    setActiveTheme(patch.appTheme);
  }
  if (saveSettingsTimer) {
    clearTimeout(saveSettingsTimer);
    saveSettingsTimer = null;
  }
  persistSettingsNow(next);
}

export function updateSettingsDebounced(
  patch: Partial<SubraSettings>,
  delayMs = 350,
) {
  const next: SubraSettings = { ...settings(), ...patch };
  settings.set(next);
  if (saveSettingsTimer) clearTimeout(saveSettingsTimer);
  saveSettingsTimer = setTimeout(() => {
    saveSettingsTimer = null;
    persistSettingsNow(settings());
  }, delayMs);
}

export function updateProvider(providerId: string, patch: Partial<AiProviderConfig>) {
  const current = settings();
  const nextProviders = current.providers.map((p) =>
    p.id === providerId ? { ...p, ...patch } : p,
  );
  updateSettings({ providers: nextProviders });
}

export function refreshLibrary(silent = false) {
  const list = scanLibrarySync(settings().libraryPath);
  videos.set(list);
  settings.set({ ...settings(), videoCount: list.length });
  if (!silent) {
    showToast(
      list.length === 1
        ? t("toast.librarySyncedOne")
        : t("toast.librarySyncedMany", { count: list.length }),
      "success",
    );
  }
}

export async function importLocalVideos(): Promise<VideoItem[]> {
  if (importingVideos()) return [];
  importingVideos.set(true);
  try {
    const raw = await SubraLibrary.pickAndImportVideos(settings().libraryPath);
    const parsed = JSON.parse(raw) as { imported: VideoItem[]; errors: string[] };
    const imported = Array.isArray(parsed.imported) ? parsed.imported : [];
    const errors = Array.isArray(parsed.errors) ? parsed.errors : [];
    refreshLibrary(true);
    if (imported.length > 0) {
      showToast(
        imported.length === 1
          ? t("toast.importedOne")
          : t("toast.importedMany", { count: imported.length }),
        "success",
      );
    } else if (errors.length > 0) {
      showToast(t("toast.importError", { error: errors[0] }), "error");
    }
    return imported;
  } catch (err) {
    showToast(t("toast.importFailed", { error: errorText(err) }), "error");
    return [];
  } finally {
    importingVideos.set(false);
  }
}

export function reloadActiveSubtitles(videoId: string) {
  try {
    const raw = SubraLibrary.loadSubtitles(settings().libraryPath, videoId);
    const cues = JSON.parse(raw) as SubtitleCue[];
    activeSubtitles.set(Array.isArray(cues) ? cues : []);
  } catch {
    activeSubtitles.set([]);
  }
}

export function openVideo(videoId: string) {
  activeVideoId.set(videoId);
  reloadActiveSubtitles(videoId);
  try {
    const savedSummary = SubraTranslate.loadSummary(
      settings().libraryPath,
      videoId,
    );
    activeSummary.set(savedSummary || "");
  } catch {
    activeSummary.set("");
  }
}

export const SIDEBAR_WIDTH = 210;
export const sidebarOpen = signal(true);
export const sidebarProgress = signal(1);
export const sidebarRenderedWidth = signal(SIDEBAR_WIDTH);
export const sidebarMounted = signal(true);

let sidebarAnimToken = 0;

export function setSidebarVisible(visible: boolean, immediate = false) {
  sidebarAnimToken += 1;
  const token = sidebarAnimToken;

  if (immediate) {
    sidebarProgress.set(visible ? 1 : 0);
    sidebarRenderedWidth.set(visible ? SIDEBAR_WIDTH : 0);
    sidebarMounted.set(visible);
    return;
  }

  if (visible && !sidebarMounted()) {
    sidebarProgress.set(0);
    sidebarRenderedWidth.set(0);
    sidebarMounted.set(true);
  }

  const startProgress = sidebarProgress();
  const endProgress = visible ? 1 : 0;
  if (Math.abs(endProgress - startProgress) < 0.001) {
    sidebarRenderedWidth.set(visible ? SIDEBAR_WIDTH : 0);
    if (!visible) sidebarMounted.set(false);
    return;
  }

  const durationMs = 280;
  let startTime: number | null = null;

  const step = (now: number) => {
    if (token !== sidebarAnimToken) return;
    if (startTime === null) {
      startTime = now;
    }
    const rawT = Math.min(1, Math.max(0, (now - startTime) / durationMs));
    const eased = 1 - Math.pow(1 - rawT, 4);
    const currentProgress = startProgress + (endProgress - startProgress) * eased;
    sidebarProgress.set(currentProgress);
    sidebarRenderedWidth.set(SIDEBAR_WIDTH * currentProgress);

    if (rawT < 1) {
      requestAnimationFrame(step);
    } else {
      sidebarProgress.set(endProgress);
      sidebarRenderedWidth.set(visible ? SIDEBAR_WIDTH : 0);
    }
  };

  requestAnimationFrame(step);
}

export function toggleSidebar() {
  const next = !sidebarOpen();
  sidebarOpen.set(next);
  setSidebarVisible(next);
}

export const playerFullscreen = signal(false);

export function closeVideo() {
  if (playerFullscreen()) {
    playerFullscreen.set(false);
    setSidebarVisible(sidebarOpen());
  }
  activeVideoId.set(null);
  activeSubtitles.set([]);
  activeSummary.set("");
}

export function savePlaybackPosition(videoId: string, positionSecs: number) {
  try {
    SubraLibrary.updatePlaybackPosition(
      settings().libraryPath,
      videoId,
      positionSecs,
    );
    videos.set(
      videos().map((v) =>
        v.id === videoId ? { ...v, lastPositionSecs: positionSecs } : v,
      ),
    );
  } catch {
    // Ignore
  }
}

export async function deleteVideoItem(videoId: string) {
  const ok = await SubraLibrary.deleteVideo(settings().libraryPath, videoId);
  if (ok) {
    if (activeVideoId() === videoId) {
      closeVideo();
    }
    refreshLibrary(true);
    showToast(t("toast.videoTrashed"), "success");
  } else {
    showToast(t("toast.videoDeleteFailed"), "error");
  }
}

export async function confirmAndDeleteVideo(video: Pick<VideoItem, "id" | "title">) {
  try {
    const res = await AlertDialog.show({
      title: t("dialog.deleteVideoTitle", { title: video.title }),
      description: t("dialog.deleteVideoDesc"),
      closeOnEscape: true,
      closeOnBackdropPress: true,
      actions: [
        { id: "cancel", label: t("dialog.cancel"), role: "cancel" },
        { id: "delete", label: t("dialog.moveToTrash"), role: "destructive" },
      ],
    });
    if (res.action !== "delete") return;
  } catch {
    // Fallback if native dialog is unavailable in headless environments
  }
  await deleteVideoItem(video.id);
}

export async function revealVideoFolder(videoId: string) {
  const ok = await SubraLibrary.revealVideoFolder(settings().libraryPath, videoId);
  if (!ok) {
    showToast(t("toast.revealFailed", { fm: fileManagerLabel }), "error");
  }
}

export async function downloadWhisperModel(modelId: string, name: string): Promise<boolean> {
  if ((installingComponentId() || setupBatchRunning()) && installingComponentId() !== "whisper-model") {
    showToast(t("toast.waitInstall"), "warning");
    return false;
  }
  if (downloadingModelId()) {
    showToast(t("toast.modelAlreadyDownloading"), "warning");
    return false;
  }
  downloadingModelId.set(modelId);
  modelDownloadError.set("");
  modelDownloadBytes.set(0);
  const refreshBytes = () => {
    try {
      const bytes = Number(SubraSpeech.modelDownloadBytes(modelId));
      if (Number.isFinite(bytes) && bytes >= 0) modelDownloadBytes.set(bytes);
    } catch {
      // Downloading remains usable if progress is temporarily unavailable.
    }
  };
  refreshBytes();
  const progressTimer = setInterval(refreshBytes, 1000);
  showToast(t("toast.downloadingItem", { name }), "info");
  try {
    const raw = await SubraSpeech.downloadModel(modelId, settings().networkProxy);
    const res = JSON.parse(raw || '{"ok":false,"error":"Unknown error"}') as {
      ok: boolean;
      error: string;
    };
    const updatedModels = loadDownloadedModelsSync();
    if (res.ok && updatedModels.includes(modelId)) {
      updateSettings({
        downloadedWhisperModels: updatedModels,
        selectedWhisperModel: modelId,
      });
      showToast(t("toast.modelActivated", { name }), "success");
      componentInstallErrors.set({ ...componentInstallErrors(), "whisper-model": "" });
      redetectComponents(true);
      return true;
    } else {
      const error = res.error || t("toast.downloadRetryHint");
      modelDownloadError.set(error);
      showToast(t("toast.downloadFailed", { error }), "error");
      return false;
    }
  } catch (err) {
    const msg = errorText(err);
    modelDownloadError.set(msg);
    showToast(t("toast.downloadError", { error: msg }), "error");
    return false;
  } finally {
    clearInterval(progressTimer);
    downloadingModelId.set(null);
    modelDownloadBytes.set(0);
  }
}

export function deleteWhisperModel(modelId: string, name: string) {
  const ok = SubraSpeech.deleteModel(modelId);
  const updatedModels = loadDownloadedModelsSync();
  const nextSelected =
    settings().selectedWhisperModel === modelId
      ? (updatedModels[0] ?? "")
      : settings().selectedWhisperModel;
  updateSettings({
    downloadedWhisperModels: updatedModels,
    selectedWhisperModel: nextSelected,
  });
  showToast(
    ok ? t("toast.modelRemoved", { name }) : t("toast.modelNotOnDisk", { name }),
    ok ? "info" : "warning",
  );
  redetectComponents(true);
}

export async function confirmAndDeleteWhisperModel(
  modelId: string,
  name: string,
  sizeLabel?: string,
) {
  try {
    const res = await AlertDialog.show({
      title: t("dialog.removeModelTitle", { name }),
      description: sizeLabel
        ? t("dialog.removeModelDescWithSize", { size: sizeLabel })
        : t("dialog.removeModelDesc"),
      closeOnEscape: true,
      closeOnBackdropPress: true,
      actions: [
        { id: "cancel", label: t("dialog.cancel"), role: "cancel" },
        { id: "delete", label: t("dialog.removeModel"), role: "destructive" },
      ],
    });
    if (res.action !== "delete") return;
  } catch {
    // Fallback if native dialog is unavailable in headless environments
  }
  deleteWhisperModel(modelId, name);
}

export async function transcribeVideo(videoId: string) {
  if (transcribingVideoId()) {
    showToast(t("toast.transcribeRunning"), "warning");
    return;
  }
  const modelId = settings().selectedWhisperModel;
  if (!modelId) {
    showToast(t("toast.selectModelFirst"), "warning");
    return;
  }
  transcribingVideoId.set(videoId);
  if (activeVideoId() === videoId) {
    activeSubtitles.set([]);
  }
  transcribeProgress.set({
    active: true,
    videoId,
    stage: "Starting Whisper...",
    percent: 2,
    segments: 0,
    latestLine: "",
  });

  let fetchedCueCount = 0;
  const pollTimer = setInterval(() => {
    try {
      const raw = SubraSpeech.getTranscribeProgressSince(fetchedCueCount);
      const parsed = JSON.parse(raw || "{}") as Partial<TranscribeProgressState>;
      if (parsed && typeof parsed.percent === "number") {
        transcribeProgress.set({
          active: Boolean(parsed.active),
          videoId: parsed.videoId ?? videoId,
          stage: parsed.stage || "Transcribing...",
          percent: parsed.percent,
          segments: parsed.segments ?? 0,
          latestLine: parsed.latestLine ?? "",
        });
        if (Array.isArray(parsed.liveCues) && parsed.liveCues.length > 0) {
          fetchedCueCount += parsed.liveCues.length;
          if (activeVideoId() === videoId) {
            activeSubtitles.set([...activeSubtitles(), ...parsed.liveCues]);
          }
        }
      }
    } catch {
      // Ignore transient parse errors
    }
  }, 250);

  showToast(t("toast.transcribing", { model: modelId }), "info");
  try {
    const raw = await SubraSpeech.transcribeVideo(
      settings().libraryPath,
      videoId,
      modelId,
    );
    const res = JSON.parse(raw || '{"ok":false,"error":"Unknown error","cueCount":0}') as {
      ok: boolean;
      error: string;
      cueCount: number;
    };
    if (res.ok) {
      refreshLibrary(true);
      if (activeVideoId() === videoId) {
        reloadActiveSubtitles(videoId);
      }
      showToast(t("toast.transcribed", { count: res.cueCount }), "success");
    } else {
      showToast(t("toast.transcribeFailed", { error: res.error }), "error");
    }
  } catch (err) {
    showToast(t("toast.transcribeError", { error: errorText(err) }), "error");
  } finally {
    clearInterval(pollTimer);
    transcribingVideoId.set(null);
    transcribeProgress.set(null);
  }
}

let activeTranslateController: AbortController | null = null;

export function cancelTranslation() {
  if (activeTranslateController) {
    activeTranslateController.abort();
    showToast(t("toast.translatingCancelling"), "warning");
  }
}

export async function translateVideoSubtitles(
  videoId: string,
  videoTitle: string,
) {
  if (translatingProgress()) {
    showToast(t("toast.translationInProgress"), "warning");
    return;
  }
  const cues = activeSubtitles();
  if (cues.length === 0) {
    showToast(t("toast.transcribeBeforeTranslate"), "warning");
    return;
  }

  const controller = new AbortController();
  activeTranslateController = controller;
  translatingProgress.set({ done: 0, total: cues.length });
  try {
    const {
      cues: translatedCues,
      cacheStats,
      cachedHits,
      failedCount,
      cancelled,
      firstError,
    } = await translateSubtitles({
      libraryPath: settings().libraryPath,
      videoId,
      videoTitle,
      cues,
      settings: settings(),
      signal: controller.signal,
      onProgress: (done, total, updatedCues) => {
        translatingProgress.set({ done, total });
        if (activeVideoId() === videoId) {
          activeSubtitles.set(updatedCues);
        }
      },
    });

    if (activeVideoId() === videoId) {
      activeSubtitles.set(translatedCues);
    }
    updateSettings({
      cachedSentences: cacheStats.sentences,
      cachedBytes: cacheStats.bytes,
    });
    if (cancelled) {
      showToast(t("toast.translationStopped"), "warning");
    } else if (failedCount > 0) {
      showToast(
        t("toast.partialTranslation", {
          failed: failedCount,
          error: firstError || t("toast.retryToFinish"),
        }),
        "warning",
      );
    } else {
      showToast(
        t("toast.translatedLines", {
          total: translatedCues.length,
          cached: cachedHits,
        }),
        "success",
      );
    }
  } catch (err) {
    showToast(t("toast.translationFailed", { error: errorText(err) }), "error");
  } finally {
    if (activeTranslateController === controller) {
      activeTranslateController = null;
    }
    translatingProgress.set(null);
  }
}

export function clearTranslationCache() {
  SubraTranslate.clearCache();
  updateSettings({ cachedSentences: 0, cachedBytes: 0 });
  showToast(t("toast.cacheCleared"), "success");
}

export async function summarizeActiveVideo(
  videoId: string,
  videoTitle: string,
) {
  if (summarizingVideoId()) {
    showToast(t("toast.summaryInProgress"), "warning");
    return;
  }
  const cues = activeSubtitles();
  if (cues.length === 0) {
    showToast(t("toast.transcribeBeforeSummary"), "warning");
    return;
  }
  summarizingVideoId.set(videoId);
  showToast(t("toast.generatingSummary"), "info");
  try {
    const text = await summarizeVideoSubtitles({
      libraryPath: settings().libraryPath,
      videoId,
      videoTitle,
      cues,
      settings: settings(),
    });
    if (activeVideoId() === videoId) {
      activeSummary.set(text);
    }
    showToast(t("toast.summarySaved"), "success");
  } catch (err) {
    showToast(t("toast.summaryFailed", { error: errorText(err) }), "error");
  } finally {
    summarizingVideoId.set(null);
  }
}

export async function exportVideoSubtitles(
  videoTitle: string,
  format: "srt" | "vtt" | "txt",
  mode: "bilingual" | "original" | "translation",
) {
  const cues = activeSubtitles();
  if (cues.length === 0) {
    showToast(t("toast.noSubtitlesExport"), "warning");
    return;
  }
  try {
    const raw = await SubraTranslate.exportSubtitles(
      JSON.stringify(cues),
      videoTitle,
      format,
      mode,
    );
    const res = JSON.parse(raw || '{"ok":false,"cancelled":false,"path":"","error":"Unknown"}') as {
      ok: boolean;
      cancelled: boolean;
      path: string;
      error: string;
    };
    if (res.cancelled) return;
    if (res.ok) {
      showToast(t("toast.exported", { format: format.toUpperCase() }), "success");
    } else {
      showToast(t("toast.exportFailed", { error: res.error }), "error");
    }
  } catch (err) {
    showToast(t("toast.exportError", { error: errorText(err) }), "error");
  }
}

export interface VideoPreviewInfo {
  ok: boolean;
  error: string;
  id: string;
  title: string;
  uploader: string;
  durationSecs: number;
  thumbnailUrl: string;
  webpageUrl: string;
  source: string;
}

export async function fetchRemoteVideoInfo(
  url: string,
): Promise<VideoPreviewInfo> {
  const raw = await SubraDownloader.fetchVideoInfo(url, settings().networkProxy);
  return JSON.parse(
    raw || '{"ok":false,"error":"Empty response from yt-dlp"}',
  ) as VideoPreviewInfo;
}

export async function downloadRemoteVideo(params: {
  url: string;
  source: "youtube" | "x";
  quality: string;
  downloadSubs: boolean;
}): Promise<VideoItem | null> {
  if (downloadingUrl()) {
    showToast(t("toast.downloadInProgress"), "warning");
    return null;
  }
  downloadingUrl.set(params.url);
  downloadProgress.set({
    active: true,
    url: params.url,
    stage: t("download.downloading"),
    percent: 0,
    speed: "",
    eta: "",
  });
  const dlPollTimer = setInterval(() => {
    try {
      const raw = SubraDownloader.getDownloadProgress();
      const parsed = JSON.parse(raw || "{}") as Partial<DownloadProgressState>;
      if (parsed && typeof parsed.percent === "number") {
        downloadProgress.set({
          active: Boolean(parsed.active),
          url: parsed.url ?? params.url,
          stage: parsed.stage || t("download.downloading"),
          percent: parsed.percent,
          speed: parsed.speed ?? "",
          eta: parsed.eta ?? "",
        });
      }
    } catch {
      // Ignore transient parse errors
    }
  }, 300);

  showToast(t("toast.downloadingYtdlp"), "info");
  try {
    const raw = await SubraDownloader.downloadVideo(
      params.url,
      settings().libraryPath,
      params.source,
      params.quality,
      params.downloadSubs,
      settings().networkProxy,
    );
    const res = JSON.parse(raw || '{"ok":false,"error":"Unknown error"}') as {
      ok: boolean;
      error: string;
      item?: VideoItem | null;
    };
    if (res.ok && res.item) {
      refreshLibrary(true);
      showToast(t("toast.downloadedVideo", { title: res.item.title }), "success");
      return res.item;
    }
    showToast(t("toast.downloadFailed", { error: res.error }), "error");
    return null;
  } catch (err) {
    showToast(t("toast.downloadError", { error: errorText(err) }), "error");
    return null;
  } finally {
    clearInterval(dlPollTimer);
    downloadingUrl.set(null);
    downloadProgress.set(null);
  }
}

export async function redetectComponentsAsync(silent = false) {
  try {
    const raw = await SubraSystem.detectComponentsAsync();
    components.set(parseDetectedComponents(raw));
  } catch {
    components.set(parseDetectedComponents(SubraSystem.detectComponents()));
  }
  if (!silent) {
    const missing = missingComponents().length;
    showToast(
      missing === 0
        ? t("toast.componentsReady")
        : t("toast.componentsCheckMissing", { missing }),
      missing === 0 ? "success" : "warning",
    );
  }
}

export function redetectComponents(silent = false) {
  void redetectComponentsAsync(silent);
}

export async function installComponent(
  componentId: string,
  name: string,
  fromBatch = false,
): Promise<boolean> {
  if (installingComponentId() || (setupBatchRunning() && !fromBatch) || downloadingModelId()) {
    showToast(t("toast.componentInstallBusy"), "warning");
    return false;
  }
  componentInstallErrors.set({ ...componentInstallErrors(), [componentId]: "" });

  if (componentId === "whisper-model") {
    installingComponentId.set(componentId);
    try {
      const ok = await downloadWhisperModel(
        "large-v3-turbo-compressed",
        "Large v3 Turbo (Compressed)",
      );
      await redetectComponentsAsync(true);
      if (!ok) {
        componentInstallErrors.set({
          ...componentInstallErrors(),
          [componentId]: modelDownloadError() || t("toast.downloadRetryHint"),
        });
      }
      return ok;
    } finally {
      installingComponentId.set(null);
    }
  }

  installingComponentId.set(componentId);
  showToast(t("toast.installingComponent", { name }), "info");
  try {
    const raw = await SubraSystem.installComponent(
      componentId,
      settings().networkProxy,
    );
    const res = JSON.parse(raw || '{"ok":false,"error":"Unknown error"}') as {
      ok: boolean;
      error: string;
    };
    await redetectComponentsAsync(true);
    const detected = components().some((c) => c.id === componentId && c.installed);
    if (res.ok && detected) {
      showToast(t("toast.installedComponent", { name }), "success");
      return true;
    }
    const error = res.error || t("toast.installNotAvailable");
    componentInstallErrors.set({ ...componentInstallErrors(), [componentId]: error });
    showToast(t("toast.installFailed", { error }), "error");
    return false;
  } catch (err) {
    const msg = errorText(err);
    componentInstallErrors.set({ ...componentInstallErrors(), [componentId]: msg });
    showToast(t("toast.installError", { error: msg }), "error");
    return false;
  } finally {
    installingComponentId.set(null);
  }
}

export async function installAllMissingComponents() {
  if (setupBatchRunning() || installingComponentId() || downloadingModelId()) {
    showToast(t("toast.setupBusy"), "warning");
    return;
  }
  setupBatchRunning.set(true);
  try {
    await redetectComponentsAsync(true);
    const missing = missingComponents();
    const failed: string[] = [];
    for (let index = 0; index < missing.length; index++) {
      const comp = missing[index];
      setupBatchProgress.set({ current: index + 1, total: missing.length, name: comp.name });
      if (!(await installComponent(comp.id, comp.name, true))) failed.push(comp.name);
    }
    await redetectComponentsAsync(true);
    showToast(
      failed.length
        ? t("toast.setupIncomplete", { names: failed.join(", ") })
        : t("toast.componentsReady"),
      failed.length ? "warning" : "success",
    );
  } finally {
    setupBatchProgress.set(null);
    setupBatchRunning.set(false);
  }
}

export async function switchLibraryFolder() {
  try {
    const chosen = await SubraSystem.pickLibraryFolder();
    if (chosen && chosen.length > 0) {
      updateSettings({ libraryPath: chosen });
      closeVideo();
      refreshLibrary(true);
      showToast(t("toast.switchedLibrary", { path: chosen }), "success");
    }
  } catch {
    showToast(t("toast.pickerDesktopOnly"), "warning");
  }
}

export async function revealLibraryFolder() {
  const ok = await SubraSystem.revealFolder(settings().libraryPath);
  if (!ok) {
    showToast(t("toast.revealFailed", { fm: fileManagerLabel }), "error");
  }
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatDuration(secs: number): string {
  if (!Number.isFinite(secs) || secs <= 0) return "00:00";
  const total = Math.floor(secs);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => (n < 10 ? `0${n}` : String(n));
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}
