import { Image, Scroll, signal, Text, View } from "nsh";
import { Button, Input, Progress } from "nsh/base";
import { Icon } from "../components/Icon";
import {
  CardDivider,
  HelperText,
  SectionTitle,
  SettingsCard,
  SettingsRow,
  SubraButton,
  SubraSelect,
  SubraSwitch,
} from "../components/SettingsRow";
import {
  downloadProgress,
  downloadRemoteVideo,
  downloadingUrl,
  fetchRemoteVideoInfo,
  formatBytes,
  formatDuration,
  openVideo,
  settings,
  showToast,
  type VideoPreviewInfo,
  videos,
} from "../store";
import { errorText, t } from "../i18n";
import { palette } from "../theme";

const QUALITY_ITEMS = [
  { value: "best", title: "Best Available (MP4)" },
  { value: "1080p", title: "1080p HD" },
  { value: "720p", title: "720p" },
  { value: "audio", title: "Audio Only (M4A)" },
];

export function SourceDownloadPage(props: { source: "youtube" | "x" }) {
  const isYouTube = props.source === "youtube";
  const url = signal("");
  const quality = signal("best");
  const downloadSubs = signal(true);
  const fetching = signal(false);
  const preview = signal<VideoPreviewInfo | null>(null);
  const errorMsg = signal("");
  const lastDownloadedId = signal<string | null>(null);

  const sourceVideos = () => videos().filter((v) => v.source === props.source);

  const handleFetch = async () => {
    const rawUrl = url().trim();
    if (!rawUrl) {
      showToast(t("toast.pasteLinkFirst"), "warning");
      return;
    }
    fetching.set(true);
    errorMsg.set("");
    try {
      const info = await fetchRemoteVideoInfo(rawUrl);
      if (info.ok) {
        preview.set(info);
      } else {
        preview.set(null);
        errorMsg.set(info.error || t("toast.fetchInfoFailed"));
      }
    } catch (err) {
      errorMsg.set(errorText(err));
    } finally {
      fetching.set(false);
    }
  };

  const handleDownload = async () => {
    const rawUrl = url().trim();
    if (!rawUrl) {
      showToast(t("toast.pasteLinkFirst"), "warning");
      return;
    }
    errorMsg.set("");
    lastDownloadedId.set(null);
    const item = await downloadRemoteVideo({
      url: rawUrl,
      source: props.source,
      quality: quality(),
      downloadSubs: downloadSubs(),
    });
    if (item) {
      lastDownloadedId.set(item.id);
      url.set("");
      preview.set(null);
    }
  };

  return (
    <Scroll
      style={{ flex: 1, backgroundColor: palette.mainBg }}
      contentStyle={{
        alignItems: "center",
        paddingTop: 28,
        paddingBottom: 48,
        paddingLeft: 32,
        paddingRight: 32,
      }}
    >
      <View style={{ width: "100%", maxWidth: 680 }}>
        {/* Header */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            marginBottom: 16,
          }}
        >
          <View
            style={{
              width: 34,
              height: 34,
              borderRadius: 9,
              backgroundColor: isYouTube ? "rgba(239, 68, 68, 0.16)" : palette.surfaceInset,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon
              name={isYouTube ? "youtube" : "x-social"}
              size={17}
              color={isYouTube ? palette.redDanger : palette.textPrimary}
            />
          </View>
          <View style={{ gap: 2 }}>
            <Text
              style={{
                color: palette.textPrimary,
                fontSize: 18,
                fontWeight: "600",
              }}
            >
              {isYouTube ? "YouTube" : "X"}
            </Text>
            <Text style={{ color: palette.textMuted, fontSize: 12 }}>
              {isYouTube ? t("download.ytDesc") : t("download.xDesc")}
            </Text>
          </View>
        </View>

        {/* URL Input Card */}
        <SettingsCard style={{ padding: 16, gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Input
              testID={`source-url-input-${props.source}`}
              value={url()}
              placeholder={
                isYouTube
                  ? "https://www.youtube.com/watch?v=..."
                  : "https://x.com/username/status/..."
              }
              onChange={({ value }) => url.set(value)}
              style={{
                flex: 1,
                color: palette.textPrimary,
                fontSize: 13,
                backgroundColor: palette.inputBg,
                borderColor: palette.cardBorder,
                borderWidth: 1,
                borderRadius: 8,
                paddingLeft: 12,
                paddingRight: 12,
                paddingTop: 8,
                paddingBottom: 8,
              }}
            />
            <SubraButton
              testID={`source-fetch-btn-${props.source}`}
              label={fetching() ? t("download.checking") : t("download.fetchInfo")}
              disabled={fetching() || downloadingUrl() !== null}
              onPress={() => {
                void handleFetch();
              }}
            />
            <Button
              testID={`source-download-btn-${props.source}`}
              disabled={downloadingUrl() !== null}
              onPress={() => {
                void handleDownload();
              }}
              style={{
                backgroundColor:
                  downloadingUrl() !== null
                    ? palette.buttonDisabledBg
                    : palette.amber,
                borderRadius: 7,
                paddingLeft: 14,
                paddingRight: 14,
                paddingTop: 7,
                paddingBottom: 7,
              }}
            >
              <Text
                style={{
                  color:
                    downloadingUrl() !== null ? palette.textMuted : palette.accentFg,
                  fontSize: 12.5,
                  fontWeight: "700",
                }}
              >
                {downloadingUrl() !== null
                  ? t("download.downloading")
                  : t("download.downloadBtn")}
              </Text>
            </Button>
          </View>

          {downloadProgress() ? (
            <View
              testID="download-progress-bar"
              style={{
                backgroundColor: palette.surfaceInset,
                borderColor: palette.cardBorder,
                borderWidth: 1,
                borderRadius: 8,
                padding: 12,
                gap: 7,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <Text
                  style={{
                    color: palette.amber,
                    fontSize: 12,
                    fontWeight: "600",
                  }}
                >
                  {downloadProgress()!.stage}
                </Text>
                <Text style={{ color: palette.textSecondary, fontSize: 11.5 }}>
                  {[
                    `${Math.round(downloadProgress()!.percent)}%`,
                    downloadProgress()!.speed || null,
                    downloadProgress()!.eta
                      ? `ETA ${downloadProgress()!.eta}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              </View>
              <Progress
                value={Math.max(2, Math.min(100, Math.round(downloadProgress()!.percent)))}
                accessibilityLabel={downloadProgress()!.stage}
                trackStyle={{
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: palette.divider,
                  overflow: "hidden",
                }}
                indicatorClass="transition-all duration-200"
                indicatorStyle={{
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: palette.amber,
                }}
              />
            </View>
          ) : null}

          {errorMsg() ? (
            <View
              style={{
                backgroundColor: "rgba(239, 68, 68, 0.12)",
                borderRadius: 7,
                padding: 10,
              }}
            >
              <Text style={{ color: palette.redDanger, fontSize: 12 }}>
                {errorMsg()}
              </Text>
            </View>
          ) : null}

          {lastDownloadedId() ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                backgroundColor: palette.greenIconBg,
                borderRadius: 8,
                paddingLeft: 12,
                paddingRight: 12,
                paddingTop: 8,
                paddingBottom: 8,
              }}
            >
              <Text style={{ color: palette.greenIconFg, fontSize: 12.5 }}>
                {t("download.completeMsg")}
              </Text>
              <SubraButton
                label={t("download.playNow")}
                onPress={() => {
                  const id = lastDownloadedId();
                  if (id) openVideo(id);
                }}
              />
            </View>
          ) : null}

          {/* Preview Box */}
          {preview() ? (
            <View
              style={{
                flexDirection: "row",
                gap: 14,
                padding: 12,
                borderRadius: 9,
                backgroundColor: palette.cardBg,
                borderColor: palette.cardBorder,
                borderWidth: 1,
                alignItems: "center",
              }}
            >
              {preview()!.thumbnailUrl ? (
                <Image
                  src={preview()!.thumbnailUrl}
                  style={{
                    width: 140,
                    height: 80,
                    borderRadius: 6,
                    objectFit: "cover",
                  }}
                />
              ) : null}
              <View style={{ flex: 1, gap: 4 }}>
                <Text
                  class="line-clamp-2"
                  style={{
                    color: palette.textPrimary,
                    fontSize: 13.5,
                    fontWeight: "600",
                    lineHeight: 18,
                  }}
                >
                  {preview()!.title}
                </Text>
                <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                  {[
                    preview()!.uploader || null,
                    preview()!.durationSecs > 0
                      ? formatDuration(preview()!.durationSecs)
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              </View>
            </View>
          ) : null}
        </SettingsCard>

        {/* Download Options */}
        <SectionTitle title={t("download.optionsTitle")} />
        <SettingsCard>
          <SettingsRow
            label={t("download.preferredQuality")}
            right={
              <SubraSelect
                value={quality()}
                items={QUALITY_ITEMS}
                accessibilityLabel={t("download.preferredQuality")}
                minWidth={190}
                onChange={(v) => quality.set(v)}
              />
            }
          />
          <CardDivider />
          <SettingsRow
            label={t("download.autoSubs")}
            description={t("download.autoSubsDesc")}
            right={
              <SubraSwitch
                checked={downloadSubs()}
                accessibilityLabel={t("download.autoSubs")}
                onChange={(checked) => downloadSubs.set(checked)}
              />
            }
          />
        </SettingsCard>
        <HelperText
          text={
            settings().networkProxy.trim()
              ? t("download.usingProxy", { proxy: settings().networkProxy })
              : t("download.directConn")
          }
        />

        {/* Previously Downloaded from this Source */}
        {sourceVideos().length > 0 ? (
          <View>
            <SectionTitle
              title={`Downloaded from ${isYouTube ? "YouTube" : "X"} (${sourceVideos().length})`}
            />
            <SettingsCard>
              {sourceVideos().map((item, idx) => (
                <View>
                  {idx > 0 ? <CardDivider /> : null}
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      paddingLeft: 16,
                      paddingRight: 16,
                      paddingTop: 12,
                      paddingBottom: 12,
                      gap: 14,
                    }}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text
                        class="truncate"
                        style={{
                          color: palette.textPrimary,
                          fontSize: 13.5,
                          fontWeight: "500",
                        }}
                      >
                        {item.title}
                      </Text>
                      <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>
                        {[
                          item.durationSecs > 0
                            ? formatDuration(item.durationSecs)
                            : null,
                          item.width > 0 ? `${item.width}×${item.height}` : null,
                          formatBytes(item.fileSizeBytes),
                          item.subtitleFile ? "CC" : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </Text>
                    </View>
                    <SubraButton
                      label="Play"
                      onPress={() => openVideo(item.id)}
                    />
                  </View>
                </View>
              ))}
            </SettingsCard>
          </View>
        ) : null}
      </View>
    </Scroll>
  );
}
