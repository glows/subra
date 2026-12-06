import {
  Clipboard,
  keymap,
  Scroll,
  signal,
  Text,
  Video,
  type VideoRef,
  View,
} from "nsh";
import {
  Button,
  Menu,
  MenuItem,
  Progress,
  ResizablePanel,
  ResizablePanelGroup,
  Tooltip,
} from "nsh/base";
import { currentWindow, type WindowRef } from "nsh/desktop";
import { Icon } from "../components/Icon";
import { SubraButton } from "../components/SettingsRow";
import {
  activeSubtitles,
  activeSummary,
  cancelTranslation,
  closeVideo,
  currentPlatform,
  exportVideoSubtitles,
  formatBytes,
  formatDuration,
  playerFullscreen,
  savePlaybackPosition,
  setSidebarVisible,
  settings,
  showToast,
  sidebarOpen,
  summarizeActiveVideo,
  summarizingVideoId,
  toggleSidebar,
  transcribeProgress,
  transcribeVideo,
  transcribingVideoId,
  translateVideoSubtitles,
  translatingProgress,
  updateSettingsDebounced,
} from "../store";
import { t } from "../i18n";
import { glassSurfaceStyle, isLiquidGlass, palette } from "../theme";
import type { SubtitleCue, VideoItem } from "../types";

/** Binary search for the active subtitle cue at time `t` (assumes cues sorted by startSecs). */
function findActiveCue(cues: SubtitleCue[], t: number): SubtitleCue | null {
  let lo = 0;
  let hi = cues.length - 1;
  let candidate = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (cues[mid].startSecs <= t) {
      candidate = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (candidate !== -1 && t <= cues[candidate].endSecs) {
    return cues[candidate];
  }
  return null;
}

const RATES = [0.75, 1.0, 1.25, 1.5, 2.0];
const SUBTITLE_SIZE_MIN = 12;
const SUBTITLE_SIZE_MAX = 32;
const SUBTITLE_SIZE_DEFAULT = 15;

type InspectorTab = "subtitles" | "summary";

const EXPORT_PRESETS: Array<{
  label: string;
  format: "srt" | "vtt" | "txt";
  mode: "bilingual" | "original" | "translation";
}> = [
  { label: "SRT · Bilingual", format: "srt", mode: "bilingual" },
  { label: "SRT · Original Only", format: "srt", mode: "original" },
  { label: "SRT · Translation Only", format: "srt", mode: "translation" },
  { label: "VTT · Bilingual", format: "vtt", mode: "bilingual" },
  { label: "TXT · Plain Transcript", format: "txt", mode: "bilingual" },
];

export function VideoPlayerPage(props: { video: VideoItem }) {
  const video = props.video;
  let playerRef: VideoRef | null = null;

  const paused = signal(false);
  const currentTime = signal(video.lastPositionSecs || 0);
  const duration = signal(video.durationSecs || 0);
  const rate = signal(1.0);
  const showInspector = signal(true);
  const inspectorWidth = signal(360);
  const renderedInspectorWidth = signal(360);
  const inspectorProgress = signal(1);
  const isAnimatingInspector = signal(false);
  const activeTab = signal<InspectorTab>("subtitles");
  const playbackError = signal("");
  const fsControlsVisible = signal(true);
  let lastSavedSec = Math.floor(video.lastPositionSecs || 0);
  let restoredInitialPosition = false;
  let inspectorBeforeFullscreen = true;
  let enteredNativeFullscreen = false;
  let hoveringFsControls = false;
  let fsHideTimer: ReturnType<typeof setTimeout> | null = null;
  let lastFsMoveMs = 0;
  let inspectorAnimToken = 0;

  const setInspectorOpen = (open: boolean, immediate = false) => {
    inspectorAnimToken += 1;
    const token = inspectorAnimToken;
    showInspector.set(open);

    const targetWidth = inspectorWidth();
    if (immediate) {
      isAnimatingInspector.set(false);
      inspectorProgress.set(open ? 1 : 0);
      renderedInspectorWidth.set(open ? targetWidth : 0);
      return;
    }

    const startProgress = inspectorProgress();
    const endProgress = open ? 1 : 0;
    if (Math.abs(endProgress - startProgress) < 0.001) {
      isAnimatingInspector.set(false);
      renderedInspectorWidth.set(open ? targetWidth : 0);
      return;
    }

    isAnimatingInspector.set(true);
    const durationMs = 280;
    let startTime: number | null = null;

    const step = (now: number) => {
      if (token !== inspectorAnimToken) return;
      if (startTime === null) {
        startTime = now;
      }
      const rawT = Math.min(1, Math.max(0, (now - startTime) / durationMs));
      // Silky ease-out quartic curve
      const eased = 1 - Math.pow(1 - rawT, 4);
      const currentProgress = startProgress + (endProgress - startProgress) * eased;
      inspectorProgress.set(currentProgress);
      renderedInspectorWidth.set(inspectorWidth() * currentProgress);

      if (rawT < 1) {
        requestAnimationFrame(step);
      } else {
        inspectorProgress.set(endProgress);
        renderedInspectorWidth.set(open ? inspectorWidth() : 0);
        isAnimatingInspector.set(false);
      }
    };

    requestAnimationFrame(step);
  };

  const clearFsHideTimer = () => {
    if (fsHideTimer) {
      clearTimeout(fsHideTimer);
      fsHideTimer = null;
    }
  };

  const scheduleFsHide = (delayMs = 2500) => {
    clearFsHideTimer();
    if (!playerFullscreen() || hoveringFsControls) return;
    fsHideTimer = setTimeout(() => {
      fsHideTimer = null;
      if (playerFullscreen() && !hoveringFsControls) {
        fsControlsVisible.set(false);
      }
    }, delayMs);
  };

  const revealFsControls = (delayMs = 2500) => {
    if (!playerFullscreen()) return;
    if (!fsControlsVisible()) {
      fsControlsVisible.set(true);
    }
    scheduleFsHide(delayMs);
  };

  const handleFsMouseMove = () => {
    if (!playerFullscreen()) return;
    const now = Date.now();
    if (!fsControlsVisible() || now - lastFsMoveMs >= 150) {
      lastFsMoveMs = now;
      revealFsControls(2500);
    }
  };

  let win: WindowRef | null = null;
  try {
    win = currentWindow();
  } catch {
    win = null;
  }

  const enterFullscreen = () => {
    if (playerFullscreen()) return;
    inspectorBeforeFullscreen = showInspector();
    setInspectorOpen(false);
    setSidebarVisible(false);
    hoveringFsControls = false;
    playerFullscreen.set(true);
    fsControlsVisible.set(true);
    scheduleFsHide(2200);
    try {
      if (win && win.state()?.mode !== "fullScreen") {
        enteredNativeFullscreen = true;
        win.setMode("fullScreen");
      }
    } catch {
      // Ignore on platforms without window modes
    }
  };

  const exitFullscreen = () => {
    if (!playerFullscreen()) return;
    clearFsHideTimer();
    hoveringFsControls = false;
    playerFullscreen.set(false);
    fsControlsVisible.set(true);
    setInspectorOpen(inspectorBeforeFullscreen);
    setSidebarVisible(sidebarOpen());
    try {
      if (win && enteredNativeFullscreen && win.state()?.mode === "fullScreen") {
        win.setMode("normal");
      }
    } catch {
      // Ignore on platforms without window modes
    }
    enteredNativeFullscreen = false;
  };

  const toggleFullscreen = () => {
    if (playerFullscreen()) {
      exitFullscreen();
    } else {
      enterFullscreen();
    }
  };

  let lastVideoPressMs = 0;
  let lastToggleFullscreenMs = 0;

  const handleVideoSurfacePress = (e?: { clickCount?: number }) => {
    const now = Date.now();
    if (now - lastToggleFullscreenMs < 400) return;
    const isDoubleClick =
      (typeof e?.clickCount === "number" && e.clickCount >= 2) ||
      (lastVideoPressMs > 0 && now - lastVideoPressMs <= 350);
    if (isDoubleClick) {
      lastVideoPressMs = 0;
      lastToggleFullscreenMs = now;
      toggleFullscreen();
    } else {
      lastVideoPressMs = now;
    }
  };

  // Sync when the user exits native OS fullscreen via macOS title bar / shortcut
  win?.on("modeChange", ({ mode }) => {
    if (mode !== "fullScreen" && playerFullscreen()) {
      clearFsHideTimer();
      hoveringFsControls = false;
      enteredNativeFullscreen = false;
      playerFullscreen.set(false);
      fsControlsVisible.set(true);
      setInspectorOpen(inspectorBeforeFullscreen);
      setSidebarVisible(sidebarOpen());
    }
  });

  if (settings().fullscreenOnOpen) {
    setTimeout(() => {
      enterFullscreen();
    }, 0);
  }

  const activeCue = () => findActiveCue(activeSubtitles(), currentTime());

  const subtitleSize = () => {
    const raw = settings().subtitleFontSize;
    if (typeof raw !== "number" || !Number.isFinite(raw)) {
      return SUBTITLE_SIZE_DEFAULT;
    }
    return Math.max(SUBTITLE_SIZE_MIN, Math.min(SUBTITLE_SIZE_MAX, Math.round(raw)));
  };

  const setSubtitleSize = (next: number) => {
    const clamped = Math.max(
      SUBTITLE_SIZE_MIN,
      Math.min(SUBTITLE_SIZE_MAX, Math.round(next)),
    );
    updateSettingsDebounced({ subtitleFontSize: clamped }, 200);
  };

  const overlayTranslationSize = () =>
    Math.max(11, Math.round(subtitleSize() * 0.9 * 2) / 2);

  const listOriginalSize = () =>
    Math.round((12.5 + (subtitleSize() - SUBTITLE_SIZE_DEFAULT) * 0.45) * 2) / 2;

  const listTranslationSize = () => Math.max(10.5, listOriginalSize() - 0.5);

  const seekTo = (secs: number) => {
    const maxDur = duration();
    const clamped =
      maxDur > 0 ? Math.max(0, Math.min(maxDur, secs)) : Math.max(0, secs);
    currentTime.set(clamped);
    playerRef?.seek(clamped);
  };

  const jumpCue = (delta: -1 | 1) => {
    const cues = activeSubtitles();
    if (cues.length === 0) return;
    const t = currentTime();
    let idx = cues.findIndex((c) => t >= c.startSecs && t <= c.endSecs);
    if (idx === -1) {
      idx = cues.findIndex((c) => c.startSecs > t);
      if (idx === -1) idx = cues.length - 1;
      else if (delta < 0) idx = Math.max(0, idx - 1);
    } else {
      idx = Math.max(0, Math.min(cues.length - 1, idx + delta));
    }
    seekTo(cues[idx].startSecs);
  };

  const stepRate = (delta: -1 | 1) => {
    const idx = RATES.indexOf(rate());
    const nextIdx = Math.max(
      0,
      Math.min(RATES.length - 1, (idx === -1 ? 1 : idx) + delta),
    );
    rate.set(RATES[nextIdx]);
    showToast(t("toast.playbackSpeed", { rate: RATES[nextIdx] }), "info");
  };

  const handleBack = () => {
    if (playerFullscreen()) {
      exitFullscreen();
    }
    savePlaybackPosition(video.id, currentTime());
    closeVideo();
  };

  // Native keyboard shortcuts (automatically unbound when VideoPlayerPage unmounts)
  keymap.bind({
    space: () => {
      paused.set(!paused());
      revealFsControls(2000);
    },
    left: () => {
      seekTo(currentTime() - 5);
      revealFsControls(2000);
    },
    right: () => {
      seekTo(currentTime() + 5);
      revealFsControls(2000);
    },
    up: () => jumpCue(-1),
    down: () => jumpCue(1),
    "[": () => {
      stepRate(-1);
      revealFsControls(2000);
    },
    "]": () => {
      stepRate(1);
      revealFsControls(2000);
    },
    f: () => toggleFullscreen(),
    escape: () => {
      if (playerFullscreen()) {
        exitFullscreen();
      } else {
        handleBack();
      }
    },
  });

  return (
    <View style={{ flex: 1, backgroundColor: palette.playerBg }}>
      {/* Top Header Bar (hidden in fullscreen playback) */}
      {playerFullscreen() ? null : (
      <View
        style={{
          ...glassSurfaceStyle("bar"),
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingLeft: 18,
          paddingRight: 18,
          paddingTop: 14,
          paddingBottom: 14,
          backgroundColor: palette.sidebarBg,
          borderBottomColor: palette.sidebarBorder,
          borderBottomWidth: 1,
          gap: 12,
        }}
      >
        <View
          style={{
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
          }}
        >
          {!sidebarOpen() ? (
            <Button
              testID="player-toggle-sidebar-btn"
              tooltip={
                <Tooltip
                  placement="bottom"
                  class="transition-opacity duration-150"
                  startingClass="opacity-0"
                  endingClass="opacity-0"
                  style={{
                    backgroundColor: palette.popupBg,
                    borderColor: palette.popupBorder,
                    borderWidth: 1,
                    borderRadius: 6,
                    paddingLeft: 8,
                    paddingRight: 8,
                    paddingTop: 4,
                    paddingBottom: 4,
                  }}
                >
                  <Text style={{ color: palette.textSecondary, fontSize: 11.5 }}>
                    {t("sidebar.show")}
                  </Text>
                </Tooltip>
              }
              onPress={toggleSidebar}
              style={{
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: palette.buttonBg,
                borderRadius: 7,
                paddingLeft: 8,
                paddingRight: 8,
                paddingTop: 6,
                paddingBottom: 6,
              }}
            >
              <Icon name="panel-left" size={14} color={palette.textPrimary} />
            </Button>
          ) : null}
          <SubraButton
            testID="player-back-btn"
            icon="arrow-left"
            label={t("common.back")}
            onPress={handleBack}
          />
          <View style={{ flex: 1, gap: 1 }}>
            <Text
              class="truncate"
              style={{
                color: palette.textPrimary,
                fontSize: 14,
                fontWeight: "600",
              }}
            >
              {video.title}
            </Text>
            <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>
              {[
                video.width > 0 ? `${video.width}×${video.height}` : null,
                duration() > 0 ? formatDuration(duration()) : null,
                formatBytes(video.fileSizeBytes),
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <SubraButton
            testID="player-fullscreen-btn"
            icon="maximize"
            label={t("player.fullscreen")}
            onPress={toggleFullscreen}
          />
          <SubraButton
            icon="panel-right"
            label={showInspector() ? t("player.hidePanel") : t("player.showPanel")}
            onPress={() => setInspectorOpen(!showInspector())}
          />
        </View>
      </View>
      )}

      {/* Player + Resizable Inspector Split */}
      <ResizablePanelGroup
        axis="horizontal"
        disabled={!showInspector() || isAnimatingInspector()}
        handleClass={
          showInspector() || isAnimatingInspector()
            ? "bg-[#292B27] group-hover:bg-[#E5A93C] group-active:bg-[#E5A93C] transition-colors duration-150"
            : "opacity-0"
        }
        handleThumbClass={
          showInspector()
            ? "h-8 w-[3px] rounded-full bg-[#E5A93C] opacity-0 group-hover:opacity-80 transition-opacity duration-150"
            : "opacity-0"
        }
        handleAccessibilityLabel="Resize subtitles inspector"
        style={{ flex: 1 }}
      >
        {/* Left: Native Video Surface */}
        <ResizablePanel
          minSize={420}
          style={{ backgroundColor: "#0B0C0B", position: "relative" }}
        >
          <View
            onMouseMove={handleFsMouseMove}
            style={{ flex: 1, position: "relative" }}
          >
            <Video
              ref={(el) => {
                playerRef = el;
              }}
              src={video.videoUrl}
              paused={paused()}
              controls={!playerFullscreen() || fsControlsVisible()}
              rate={rate()}
              progressUpdateInterval={250}
              onLoad={(e) => {
                playbackError.set("");
                if (e.duration > 0) duration.set(e.duration);
                if (!restoredInitialPosition && video.lastPositionSecs > 2) {
                  restoredInitialPosition = true;
                  playerRef?.seek(video.lastPositionSecs);
                }
              }}
              onProgress={(e) => {
                currentTime.set(e.currentTime);
                if (e.duration > 0) duration.set(e.duration);
                const whole = Math.floor(e.currentTime);
                if (Math.abs(whole - lastSavedSec) >= 5) {
                  lastSavedSec = whole;
                  savePlaybackPosition(video.id, e.currentTime);
                }
              }}
              onError={(e) => {
                playbackError.set(e.message || t("toast.videoLoadFailed"));
              }}
              style={{ flex: 1 }}
            />

            {/* Double-click & mouse-activity hit layer over the video canvas */}
            <View
              testID="video-doubleclick-surface"
              onPress={handleVideoSurfacePress}
              onMouseMove={handleFsMouseMove}
              onMouseEnter={handleFsMouseMove}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                bottom: playerFullscreen() && !fsControlsVisible() ? 0 : 84,
              }}
            />

            {/* Floating Subtitle Overlay */}
            {activeCue() ? (
              <View
                style={{
                  position: "absolute",
                  left: 36,
                  right: 36,
                  bottom: 36,
                  alignItems: "center",
                  pointerEvents: "none",
                  transform: [
                    {
                      translateY:
                        playerFullscreen() && !fsControlsVisible() ? 0 : -32,
                    },
                  ],
                  transitionProperty: "transform",
                  transitionDuration: "280ms",
                  transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
                }}
              >
                <View
                  style={{
                    ...glassSurfaceStyle("popup"),
                    backgroundColor: isLiquidGlass()
                      ? "rgba(15, 23, 42, 0.72)"
                      : "rgba(12, 13, 12, 0.82)",
                    borderColor: isLiquidGlass()
                      ? "rgba(255, 255, 255, 0.22)"
                      : "transparent",
                    borderWidth: isLiquidGlass() ? 1 : 0,
                    borderRadius: 10,
                    paddingLeft: 16,
                    paddingRight: 16,
                    paddingTop: 8,
                    paddingBottom: 8,
                    gap: 3,
                    maxWidth: Math.min(
                      880,
                      640 + Math.max(0, subtitleSize() - SUBTITLE_SIZE_DEFAULT) * 16,
                    ),
                  }}
                >
                  <Text
                    style={{
                      color: "#FFFFFF",
                      fontSize: subtitleSize(),
                      fontWeight: "600",
                      textAlign: "center",
                    }}
                  >
                    {activeCue()!.text}
                  </Text>
                  {activeCue()!.translation ? (
                    <Text
                      style={{
                        color: palette.amber,
                        fontSize: overlayTranslationSize(),
                        textAlign: "center",
                      }}
                    >
                      {activeCue()!.translation}
                    </Text>
                  ) : null}
                </View>
              </View>
            ) : null}

            {playbackError() ? (
              <View
                style={{
                  position: "absolute",
                  top: 16,
                  left: 16,
                  right: 16,
                  backgroundColor: "#3A2222",
                  borderRadius: 8,
                  padding: 12,
                }}
              >
                <Text style={{ color: "#FCA5A5", fontSize: 12.5 }}>
                  {playbackError()}
                </Text>
              </View>
            ) : null}
          </View>

          {/* Bottom Playback Control & Shortcut Hint Bar (auto-hides with animation in fullscreen) */}
          <View
            testID="player-bottom-controls"
            onMouseEnter={() => {
              hoveringFsControls = true;
              clearFsHideTimer();
              if (playerFullscreen()) fsControlsVisible.set(true);
            }}
            onMouseLeave={() => {
              hoveringFsControls = false;
              if (playerFullscreen()) scheduleFsHide(1800);
            }}
            style={{
              position: playerFullscreen() ? "absolute" : "relative",
              left: playerFullscreen() ? 0 : undefined,
              right: playerFullscreen() ? 0 : undefined,
              bottom: playerFullscreen() ? 0 : undefined,
              opacity: playerFullscreen() && !fsControlsVisible() ? 0 : 1,
              transform: [
                {
                  translateY:
                    playerFullscreen() && !fsControlsVisible() ? 22 : 0,
                },
              ],
              transitionProperty: "opacity, transform",
              transitionDuration: "280ms",
              transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
              pointerEvents:
                playerFullscreen() && !fsControlsVisible() ? "none" : "auto",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingLeft: 16,
              paddingRight: 16,
              paddingTop: 9,
              paddingBottom: 9,
              backgroundColor: playerFullscreen()
                ? isLiquidGlass()
                  ? "rgba(248, 251, 255, 0.84)"
                  : "rgba(22, 23, 21, 0.88)"
                : palette.playerBarBg,
              ...glassSurfaceStyle("bar"),
              borderTopColor: palette.sidebarBorder,
              borderTopWidth: 1,
              gap: 12,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Button
                testID="player-play-pause-btn"
                onPress={() => paused.set(!paused())}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  backgroundColor: palette.buttonBg,
                  borderRadius: 6,
                  paddingLeft: 10,
                  paddingRight: 10,
                  paddingTop: 4,
                  paddingBottom: 4,
                }}
              >
                <Icon
                  name={paused() ? "play" : "pause"}
                  size={12}
                  color={palette.textPrimary}
                />
                <Text style={{ color: palette.textPrimary, fontSize: 12 }}>
                  {paused() ? t("common.play") : t("common.pause")}
                </Text>
              </Button>
              <Text style={{ color: palette.textSecondary, fontSize: 12 }}>
                {`${formatDuration(currentTime())} / ${formatDuration(duration())}`}
              </Text>
            </View>

            <Text style={{ color: palette.textMuted, fontSize: 11 }}>
              {t("player.shortcuts")}
            </Text>

            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                {RATES.map((r) => {
                  const active = rate() === r;
                  return (
                    <Button
                      onPress={() => rate.set(r)}
                      style={{
                        paddingLeft: 7,
                        paddingRight: 7,
                        paddingTop: 3,
                        paddingBottom: 3,
                        borderRadius: 5,
                        backgroundColor: active
                          ? palette.amberSoftBg
                          : "transparent",
                      }}
                    >
                      <Text
                        style={{
                          color: active ? palette.amber : palette.textSecondary,
                          fontSize: 11.5,
                          fontWeight: active ? "600" : "400",
                        }}
                      >
                        {`${r}x`}
                      </Text>
                    </Button>
                  );
                })}
              </View>

              {playerFullscreen() ? (
                <Button
                  testID="player-bottom-panel-btn"
                  onPress={() => setInspectorOpen(!showInspector())}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 5,
                    backgroundColor: showInspector()
                      ? palette.amberSoftBg
                      : palette.buttonBg,
                    borderRadius: 6,
                    paddingLeft: 9,
                    paddingRight: 9,
                    paddingTop: 4,
                    paddingBottom: 4,
                  }}
                >
                  <Icon
                    name="panel-right"
                    size={12}
                    color={showInspector() ? palette.amber : palette.textPrimary}
                  />
                  <Text
                    style={{
                      color: showInspector() ? palette.amber : palette.textPrimary,
                      fontSize: 11.5,
                      fontWeight: "500",
                    }}
                  >
                    {showInspector() ? t("player.hidePanel") : t("player.showPanel")}
                  </Text>
                </Button>
              ) : null}

              <Button
                testID="player-bottom-fullscreen-btn"
                onPress={toggleFullscreen}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  backgroundColor: playerFullscreen()
                    ? palette.amberSoftBg
                    : palette.buttonBg,
                  borderRadius: 6,
                  paddingLeft: 9,
                  paddingRight: 9,
                  paddingTop: 4,
                  paddingBottom: 4,
                }}
              >
                <Icon
                  name={playerFullscreen() ? "minimize" : "maximize"}
                  size={12}
                  color={playerFullscreen() ? palette.amber : palette.textPrimary}
                />
                <Text
                  style={{
                    color: playerFullscreen() ? palette.amber : palette.textPrimary,
                    fontSize: 11.5,
                    fontWeight: "500",
                  }}
                >
                  {playerFullscreen()
                    ? t("player.exitFullscreen")
                    : t("player.fullscreen")}
                </Text>
              </Button>
            </View>
          </View>
        </ResizablePanel>

        {/* Right: Resizable Subtitles & AI Summary Inspector */}
        <ResizablePanel
          size={renderedInspectorWidth()}
          minSize={showInspector() && !isAnimatingInspector() ? 280 : 0}
          maxSize={560}
          fixed
          onResize={({ size }) => {
            if (!isAnimatingInspector() && showInspector()) {
              inspectorWidth.set(size);
              renderedInspectorWidth.set(size);
            }
          }}
          style={{
            ...glassSurfaceStyle("sidebar"),
            backgroundColor: palette.sidebarBg,
            overflow: "hidden",
            pointerEvents: showInspector() ? "auto" : "none",
          }}
        >
          <View
            style={{
              width: inspectorWidth(),
              flex: 1,
              opacity: Math.min(1, inspectorProgress() * 1.15),
              transform: [
                {
                  translateX: (1 - inspectorProgress()) * 16,
                },
              ],
            }}
          >
            {/* Inspector Tab Switcher */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                padding: 8,
                gap: 6,
                borderBottomColor: palette.sidebarBorder,
                borderBottomWidth: 1,
              }}
            >
              <View
                testID="tab-subtitles"
                onPress={() => activeTab.set("subtitles")}
                style={{
                  flex: 1,
                  alignItems: "center",
                  paddingTop: 6,
                  paddingBottom: 6,
                  borderRadius: 7,
                  cursor: "pointer",
                  backgroundColor:
                    activeTab() === "subtitles"
                      ? palette.sidebarActiveBg
                      : "transparent",
                }}
              >
                <Text
                  style={{
                    color:
                      activeTab() === "subtitles"
                        ? palette.amber
                        : palette.textSecondary,
                    fontSize: 12.5,
                    fontWeight: "600",
                  }}
                >
                  {t("player.tab.subtitles", { count: activeSubtitles().length })}
                </Text>
              </View>
              <View
                testID="tab-summary"
                onPress={() => activeTab.set("summary")}
                style={{
                  flex: 1,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  paddingTop: 6,
                  paddingBottom: 6,
                  borderRadius: 7,
                  cursor: "pointer",
                  backgroundColor:
                    activeTab() === "summary"
                      ? palette.sidebarActiveBg
                      : "transparent",
                }}
              >
                <Icon
                  name="sparkles"
                  size={13}
                  color={
                    activeTab() === "summary"
                      ? palette.amber
                      : palette.textSecondary
                  }
                />
                <Text
                  style={{
                    color:
                      activeTab() === "summary"
                        ? palette.amber
                        : palette.textSecondary,
                    fontSize: 12.5,
                    fontWeight: "600",
                  }}
                >
                  {t("player.tab.summary")}
                </Text>
              </View>
            </View>

            {/* Tab Content */}
            {activeTab() === "subtitles" ? (
              <View style={{ flex: 1 }}>
                {/* Subtitles Action Bar */}
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingLeft: 12,
                    paddingRight: 12,
                    paddingTop: 10,
                    paddingBottom: 10,
                    borderBottomColor: palette.sidebarBorder,
                    borderBottomWidth: 1,
                    gap: 6,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <SubraButton
                      testID="player-transcribe-btn"
                      label={
                        transcribingVideoId() === video.id
                          ? `${transcribeProgress()?.percent ?? 0}%`
                          : t("player.transcribe")
                      }
                      disabled={transcribingVideoId() !== null}
                      onPress={() => {
                        void transcribeVideo(video.id);
                      }}
                    />
                    <Button
                      testID="player-translate-btn"
                      disabled={
                        translatingProgress() === null &&
                        activeSubtitles().length === 0
                      }
                      onPress={() => {
                        if (translatingProgress() !== null) {
                          cancelTranslation();
                        } else {
                          void translateVideoSubtitles(video.id, video.title);
                        }
                      }}
                      style={{
                        backgroundColor:
                          translatingProgress() !== null
                            ? "#3A2222"
                            : activeSubtitles().length === 0
                              ? palette.buttonDisabledBg
                              : palette.amber,
                        borderRadius: 7,
                        paddingLeft: 10,
                        paddingRight: 10,
                        paddingTop: 6,
                        paddingBottom: 6,
                      }}
                    >
                      <Text
                        style={{
                          color:
                            translatingProgress() !== null
                              ? "#FCA5A5"
                              : activeSubtitles().length === 0
                                ? palette.textMuted
                                : palette.accentFg,
                          fontSize: 12,
                          fontWeight: "700",
                        }}
                      >
                        {translatingProgress()
                          ? `${translatingProgress()!.done}/${translatingProgress()!.total} ✕`
                          : t("player.translate")}
                      </Text>
                    </Button>
                  </View>

                  <Menu
                    placement="bottom"
                    align="end"
                    offset={6}
                    popupClass="transition-all duration-150"
                    popupStartingClass="opacity-0 scale-95"
                    popupEndingClass="opacity-0 scale-95"
                    popupStyle={{
                      ...glassSurfaceStyle("popup"),
                      minWidth: 220,
                      backgroundColor: palette.popupBg,
                      borderColor: palette.popupBorder,
                      borderWidth: 1,
                      borderRadius: 10,
                      padding: 5,
                      gap: 2,
                    }}
                    trigger={
                      <Button
                        testID="player-export-btn"
                        disabled={activeSubtitles().length === 0}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 5,
                          backgroundColor:
                            activeSubtitles().length === 0
                              ? palette.buttonDisabledBg
                              : palette.buttonBg,
                          borderRadius: 7,
                          paddingLeft: 12,
                          paddingRight: 10,
                          paddingTop: 6,
                          paddingBottom: 6,
                        }}
                      >
                        <Text
                          style={{
                            color:
                              activeSubtitles().length === 0
                                ? palette.textMuted
                                : palette.textPrimary,
                            fontSize: 12.5,
                            fontWeight: "500",
                          }}
                        >
                          {t("player.export")}
                        </Text>
                        <Icon
                          name="chevron-down"
                          size={12}
                          color={
                            activeSubtitles().length === 0
                              ? palette.textMuted
                              : palette.textSecondary
                          }
                        />
                      </Button>
                    }
                  >
                    {EXPORT_PRESETS.map((preset) => (
                      <MenuItem
                        onSelect={() => {
                          void exportVideoSubtitles(
                            video.title,
                            preset.format,
                            preset.mode,
                          );
                        }}
                        class="hover:bg-[#2F322D] focus:bg-[#2F322D]"
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          paddingLeft: 10,
                          paddingRight: 10,
                          paddingTop: 7,
                          paddingBottom: 7,
                          borderRadius: 6,
                          cursor: "pointer",
                        }}
                      >
                        <Text
                          style={{
                            color: palette.textPrimary,
                            fontSize: 12.5,
                          }}
                        >
                          {preset.label}
                        </Text>
                        <Text
                          style={{
                            color: palette.amber,
                            fontSize: 11,
                            fontWeight: "600",
                          }}
                        >
                          {`.${preset.format}`}
                        </Text>
                      </MenuItem>
                    ))}
                  </Menu>
                </View>

                {/* Subtitle Font Size Control */}
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingLeft: 12,
                    paddingRight: 12,
                    paddingTop: 7,
                    paddingBottom: 7,
                    borderBottomColor: palette.sidebarBorder,
                    borderBottomWidth: 1,
                    gap: 8,
                  }}
                >
                  <Text
                    style={{
                      color: palette.textSecondary,
                      fontSize: 12,
                      fontWeight: "500",
                    }}
                  >
                    {t("player.subtitleSize")}
                  </Text>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <Button
                      testID="subtitle-size-decrease"
                      disabled={subtitleSize() <= SUBTITLE_SIZE_MIN}
                      onPress={() => setSubtitleSize(subtitleSize() - 1)}
                      style={{
                        minWidth: 28,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor:
                          subtitleSize() <= SUBTITLE_SIZE_MIN
                            ? palette.buttonDisabledBg
                            : palette.buttonBg,
                        borderRadius: 6,
                        paddingLeft: 8,
                        paddingRight: 8,
                        paddingTop: 4,
                        paddingBottom: 4,
                      }}
                    >
                      <Text
                        style={{
                          color:
                            subtitleSize() <= SUBTITLE_SIZE_MIN
                              ? palette.textMuted
                              : palette.textPrimary,
                          fontSize: 12,
                          fontWeight: "600",
                        }}
                      >
                        A-
                      </Text>
                    </Button>
                    <Button
                      testID="subtitle-size-reset"
                      tooltip={
                        <Tooltip
                          placement="bottom"
                          class="transition-opacity duration-150"
                          startingClass="opacity-0"
                          endingClass="opacity-0"
                          style={{
                            backgroundColor: palette.popupBg,
                            borderColor: palette.popupBorder,
                            borderWidth: 1,
                            borderRadius: 6,
                            paddingLeft: 8,
                            paddingRight: 8,
                            paddingTop: 4,
                            paddingBottom: 4,
                          }}
                        >
                          <Text style={{ color: palette.textSecondary, fontSize: 11.5 }}>
                            {t("player.subtitleSizeReset", {
                              size: SUBTITLE_SIZE_DEFAULT,
                            })}
                          </Text>
                        </Tooltip>
                      }
                      onPress={() => setSubtitleSize(SUBTITLE_SIZE_DEFAULT)}
                      style={{
                        minWidth: 44,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor:
                          subtitleSize() === SUBTITLE_SIZE_DEFAULT
                            ? "transparent"
                            : palette.amberSoftBg,
                        borderRadius: 6,
                        paddingLeft: 6,
                        paddingRight: 6,
                        paddingTop: 4,
                        paddingBottom: 4,
                      }}
                    >
                      <Text
                        style={{
                          color:
                            subtitleSize() === SUBTITLE_SIZE_DEFAULT
                              ? palette.textSecondary
                              : palette.amber,
                          fontSize: 12,
                          fontWeight: "600",
                        }}
                      >
                        {`${subtitleSize()}px`}
                      </Text>
                    </Button>
                    <Button
                      testID="subtitle-size-increase"
                      disabled={subtitleSize() >= SUBTITLE_SIZE_MAX}
                      onPress={() => setSubtitleSize(subtitleSize() + 1)}
                      style={{
                        minWidth: 28,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor:
                          subtitleSize() >= SUBTITLE_SIZE_MAX
                            ? palette.buttonDisabledBg
                            : palette.buttonBg,
                        borderRadius: 6,
                        paddingLeft: 8,
                        paddingRight: 8,
                        paddingTop: 4,
                        paddingBottom: 4,
                      }}
                    >
                      <Text
                        style={{
                          color:
                            subtitleSize() >= SUBTITLE_SIZE_MAX
                              ? palette.textMuted
                              : palette.textPrimary,
                          fontSize: 12,
                          fontWeight: "600",
                        }}
                      >
                        A+
                      </Text>
                    </Button>
                  </View>
                </View>

                {/* Live Whisper Transcription Progress Banner */}
                {transcribingVideoId() === video.id && transcribeProgress() ? (
                  <View
                    testID="transcribe-progress-panel"
                    style={{
                      padding: 14,
                      backgroundColor: palette.surfaceInset,
                      borderBottomColor: palette.sidebarBorder,
                      borderBottomWidth: 1,
                      gap: 8,
                    }}
                  >
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                      }}
                    >
                      <Text
                        style={{
                          color: palette.amber,
                          fontSize: 12,
                          fontWeight: "600",
                        }}
                      >
                        {transcribeProgress()!.stage}
                      </Text>
                      <Text
                        style={{
                          color: palette.textSecondary,
                          fontSize: 11.5,
                          fontWeight: "600",
                        }}
                      >
                        {`${transcribeProgress()!.percent}%`}
                      </Text>
                    </View>

                    <Progress
                      value={Math.max(3, transcribeProgress()!.percent)}
                      accessibilityLabel={transcribeProgress()!.stage}
                      trackStyle={{
                        height: 6,
                        borderRadius: 3,
                        backgroundColor: palette.surfaceInset,
                        overflow: "hidden",
                      }}
                      indicatorClass="transition-all duration-200"
                      indicatorStyle={{
                        height: 6,
                        borderRadius: 3,
                        backgroundColor: palette.amber,
                      }}
                    />

                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <Text
                        class="truncate"
                        style={{
                          flex: 1,
                          color: palette.textSecondary,
                          fontSize: 11.5,
                        }}
                      >
                        {transcribeProgress()!.latestLine ||
                          (currentPlatform === "macos"
                            ? "Preparing audio & Metal GPU..."
                            : "Preparing audio & Whisper...")}
                      </Text>
                      {transcribeProgress()!.segments > 0 ? (
                        <Text style={{ color: palette.textMuted, fontSize: 11 }}>
                          {`${transcribeProgress()!.segments} segs`}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                ) : null}

                {/* Subtitle Cue List */}
                {activeSubtitles().length === 0 ? (
                  <View
                    style={{
                      flex: 1,
                      alignItems: "center",
                      justifyContent: "center",
                      padding: 24,
                      gap: 10,
                    }}
                  >
                    <Text
                      style={{
                        color: palette.textPrimary,
                        fontSize: 13.5,
                        fontWeight: "600",
                      }}
                    >
                      {transcribingVideoId() === video.id
                        ? t("player.runningWhisper")
                        : t("player.noSubsTitle")}
                    </Text>
                    <Text
                      style={{
                        color: palette.textMuted,
                        fontSize: 12,
                        lineHeight: 17,
                        textAlign: "center",
                      }}
                    >
                      {transcribingVideoId() === video.id
                        ? t("player.runningWhisperDesc")
                        : t("player.noSubsDesc")}
                    </Text>
                  </View>
                ) : (
                  <Scroll
                    style={{ flex: 1 }}
                    contentStyle={{ padding: 10, gap: 6 }}
                  >
                    {(() => {
                      const currentCueIndex = activeCue()?.index ?? -1;
                      return activeSubtitles().map((cue) => {
                        const isCurrent = currentCueIndex === cue.index;
                        return (
                          <View
                            onPress={() => seekTo(cue.startSecs)}
                            style={{
                              padding: 10,
                              borderRadius: 8,
                              cursor: "pointer",
                              backgroundColor: isCurrent
                                ? palette.sidebarActiveBg
                                : palette.cueCardBg,
                              borderColor: isCurrent
                                ? palette.sidebarActiveBorder
                                : "transparent",
                              borderWidth: 1,
                              gap: 3,
                            }}
                          >
                            <Text
                              style={{
                                color: isCurrent
                                  ? palette.amber
                                  : palette.textMuted,
                                fontSize: 10.5,
                                fontWeight: "600",
                              }}
                            >
                              {formatDuration(cue.startSecs)}
                            </Text>
                            <Text
                              style={{
                                color: palette.textPrimary,
                                fontSize: listOriginalSize(),
                                lineHeight: Math.round(listOriginalSize() * 1.4),
                              }}
                            >
                              {cue.text}
                            </Text>
                            {cue.translation ? (
                              <Text
                                style={{
                                  color: palette.textSecondary,
                                  fontSize: listTranslationSize(),
                                  lineHeight: Math.round(listTranslationSize() * 1.38),
                                }}
                              >
                                {cue.translation}
                              </Text>
                            ) : null}
                          </View>
                        );
                      });
                    })()}
                  </Scroll>
                )}
              </View>
            ) : (
              /* AI Summary Tab */
              <View style={{ flex: 1 }}>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingLeft: 12,
                    paddingRight: 12,
                    paddingTop: 10,
                    paddingBottom: 10,
                    borderBottomColor: palette.sidebarBorder,
                    borderBottomWidth: 1,
                    gap: 8,
                  }}
                >
                  <Button
                    testID="player-summarize-btn"
                    disabled={
                      summarizingVideoId() !== null ||
                      activeSubtitles().length === 0
                    }
                    onPress={() => {
                      void summarizeActiveVideo(video.id, video.title);
                    }}
                    style={{
                      backgroundColor:
                        summarizingVideoId() !== null ||
                        activeSubtitles().length === 0
                          ? palette.buttonDisabledBg
                          : palette.amber,
                      borderRadius: 7,
                      paddingLeft: 12,
                      paddingRight: 12,
                      paddingTop: 6,
                      paddingBottom: 6,
                    }}
                  >
                    <Text
                      style={{
                        color:
                          summarizingVideoId() !== null ||
                          activeSubtitles().length === 0
                            ? palette.textMuted
                            : palette.accentFg,
                        fontSize: 12,
                        fontWeight: "700",
                      }}
                    >
                      {summarizingVideoId() === video.id
                        ? "Summarizing..."
                        : activeSummary()
                          ? "Regenerate Summary"
                          : "✦ Generate Summary"}
                    </Text>
                  </Button>

                  {activeSummary() ? (
                    <SubraButton
                      testID="copy-summary-btn"
                      icon="copy"
                      label="Copy"
                      onPress={() => {
                        void Clipboard.writeText(activeSummary());
                        showToast(t("toast.summaryCopied"), "success");
                      }}
                    />
                  ) : null}
                </View>

                {activeSummary() ? (
                  <Scroll
                    style={{ flex: 1 }}
                    contentStyle={{ padding: 14, gap: 8 }}
                  >
                    <Text
                      style={{
                        color: palette.textPrimary,
                        fontSize: 12.5,
                        lineHeight: 20,
                      }}
                    >
                      {activeSummary()}
                    </Text>
                  </Scroll>
                ) : (
                  <View
                    style={{
                      flex: 1,
                      alignItems: "center",
                      justifyContent: "center",
                      padding: 24,
                      gap: 10,
                    }}
                  >
                    <Text
                      style={{
                        color: palette.textPrimary,
                        fontSize: 13.5,
                        fontWeight: "600",
                      }}
                    >
                      {summarizingVideoId() === video.id
                        ? t("player.analyzingTranscript")
                        : t("player.aiSummaryTitle")}
                    </Text>
                    <Text
                      style={{
                        color: palette.textMuted,
                        fontSize: 12,
                        lineHeight: 17,
                        textAlign: "center",
                      }}
                    >
                      {activeSubtitles().length === 0
                        ? t("player.aiSummaryNeedSubs")
                        : t("player.aiSummaryDesc")}
                    </Text>
                  </View>
                )}
              </View>
            )}
          </View>
        </ResizablePanel>
      </ResizablePanelGroup>
    </View>
  );
}
