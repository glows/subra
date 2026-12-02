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
import { Icon } from "../components/Icon";
import { SubraButton } from "../components/SettingsRow";
import {
  activeSubtitles,
  activeSummary,
  cancelTranslation,
  closeVideo,
  confirmAndDeleteVideo,
  currentPlatform,
  exportVideoSubtitles,
  fileManagerLabel,
  formatBytes,
  formatDuration,
  revealVideoFolder,
  savePlaybackPosition,
  showToast,
  summarizeActiveVideo,
  summarizingVideoId,
  transcribeProgress,
  transcribeVideo,
  transcribingVideoId,
  translateVideoSubtitles,
  translatingProgress,
} from "../store";
import { t } from "../i18n";
import { palette } from "../theme";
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
  const activeTab = signal<InspectorTab>("subtitles");
  const playbackError = signal("");
  let lastSavedSec = Math.floor(video.lastPositionSecs || 0);
  let restoredInitialPosition = false;

  const activeCue = () => findActiveCue(activeSubtitles(), currentTime());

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
    savePlaybackPosition(video.id, currentTime());
    closeVideo();
  };

  // Native keyboard shortcuts (automatically unbound when VideoPlayerPage unmounts)
  keymap.bind({
    space: () => paused.set(!paused()),
    left: () => seekTo(currentTime() - 5),
    right: () => seekTo(currentTime() + 5),
    up: () => jumpCue(-1),
    down: () => jumpCue(1),
    "[": () => stepRate(-1),
    "]": () => stepRate(1),
    escape: () => {
      handleBack();
    },
  });

  return (
    <View style={{ flex: 1, backgroundColor: "#141513" }}>
      {/* Top Header Bar */}
      <View
        style={{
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
            icon="panel-right"
            label={showInspector() ? t("player.hidePanel") : t("player.showPanel")}
            onPress={() => showInspector.set(!showInspector())}
          />
          <SubraButton
            icon="folder"
            label={fileManagerLabel}
            onPress={() => {
              void revealVideoFolder(video.id);
            }}
          />
          <Button
            testID="player-delete-btn"
            tooltip={
              <Tooltip
                placement="bottom"
                class="transition-opacity duration-150"
                startingClass="opacity-0"
                endingClass="opacity-0"
                style={{
                  backgroundColor: "#1E201D",
                  borderColor: "#3A3D37",
                  borderWidth: 1,
                  borderRadius: 6,
                  paddingLeft: 8,
                  paddingRight: 8,
                  paddingTop: 4,
                  paddingBottom: 4,
                }}
              >
                <Text style={{ color: "#FCA5A5", fontSize: 11.5 }}>
                  {t("player.deleteTooltip")}
                </Text>
              </Tooltip>
            }
            onPress={() => {
              void confirmAndDeleteVideo(video);
            }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              backgroundColor: "#3A2222",
              borderRadius: 7,
              paddingLeft: 11,
              paddingRight: 11,
              paddingTop: 6,
              paddingBottom: 6,
            }}
          >
            <Icon name="trash" size={13} color="#FCA5A5" />
            <Text style={{ color: "#FCA5A5", fontSize: 12.5, fontWeight: "500" }}>
              {t("common.delete")}
            </Text>
          </Button>
        </View>
      </View>

      {/* Player + Resizable Inspector Split */}
      <ResizablePanelGroup
        axis="horizontal"
        handleClass="bg-[#292B27] group-hover:bg-[#E5A93C] group-active:bg-[#E5A93C] transition-colors duration-150"
        handleThumbClass="h-8 w-[3px] rounded-full bg-[#E5A93C] opacity-0 group-hover:opacity-80 transition-opacity duration-150"
        handleAccessibilityLabel="Resize subtitles inspector"
        style={{ flex: 1 }}
      >
        {/* Left: Native Video Surface */}
        <ResizablePanel minSize={420} style={{ backgroundColor: "#0B0C0B" }}>
          <View style={{ flex: 1, position: "relative" }}>
            <Video
              ref={(el) => {
                playerRef = el;
              }}
              src={video.videoUrl}
              paused={paused()}
              controls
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

            {/* Floating Subtitle Overlay */}
            {activeCue() ? (
              <View
                style={{
                  position: "absolute",
                  left: 36,
                  right: 36,
                  bottom: 64,
                  alignItems: "center",
                  pointerEvents: "none",
                }}
              >
                <View
                  style={{
                    backgroundColor: "rgba(12, 13, 12, 0.82)",
                    borderRadius: 8,
                    paddingLeft: 16,
                    paddingRight: 16,
                    paddingTop: 8,
                    paddingBottom: 8,
                    gap: 3,
                    maxWidth: 640,
                  }}
                >
                  <Text
                    style={{
                      color: "#FFFFFF",
                      fontSize: 15,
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
                        fontSize: 13.5,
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

          {/* Bottom Playback Control & Shortcut Hint Bar */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingLeft: 16,
              paddingRight: 16,
              paddingTop: 9,
              paddingBottom: 9,
              backgroundColor: "#161715",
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
          </View>
        </ResizablePanel>

        {/* Right: Resizable Subtitles & AI Summary Inspector */}
        <ResizablePanel
          size={inspectorWidth()}
          minSize={280}
          maxSize={560}
          fixed
          visible={showInspector()}
          onResize={({ size }) => inspectorWidth.set(size)}
          style={{
            backgroundColor: palette.sidebarBg,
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
                                : "#1B160C",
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
                      minWidth: 220,
                      backgroundColor: "#222420",
                      borderColor: "#3A3D37",
                      borderWidth: 1,
                      borderRadius: 9,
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

                {/* Live Whisper Transcription Progress Banner */}
                {transcribingVideoId() === video.id && transcribeProgress() ? (
                  <View
                    testID="transcribe-progress-panel"
                    style={{
                      padding: 14,
                      backgroundColor: "#1D1B17",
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
                        backgroundColor: "#2F312D",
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
                                : "#1C1C1A",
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
                                fontSize: 12.5,
                                lineHeight: 17,
                              }}
                            >
                              {cue.text}
                            </Text>
                            {cue.translation ? (
                              <Text
                                style={{
                                  color: palette.textSecondary,
                                  fontSize: 12,
                                  lineHeight: 16,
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
                            : "#1B160C",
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
        </ResizablePanel>
      </ResizablePanelGroup>
    </View>
  );
}
