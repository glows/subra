import { Image, Scroll, signal, Text, View } from "nsh";
import {
  Button,
  ContextMenu,
  Input,
  MenuItem,
  MenuSeparator,
  Tooltip,
} from "nsh/base";
import { Icon } from "../components/Icon";
import { SettingsCard, SubraButton } from "../components/SettingsRow";
import {
  confirmAndDeleteVideo,
  fileManagerLabel,
  formatBytes,
  formatDuration,
  importLocalVideos,
  importingVideos,
  openVideo,
  refreshLibrary,
  revealLibraryFolder,
  revealVideoFolder,
  settings,
  sidebarOpen,
  toggleSidebar,
  videos,
} from "../store";
import { t } from "../i18n";
import { glassSurfaceStyle, isLiquidGlass, palette } from "../theme";
import type { VideoItem } from "../types";

type SourceFilter = "all" | "local" | "youtube" | "x";

const FILTER_TABS: { id: SourceFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "local", label: "Local" },
  { id: "youtube", label: "YouTube" },
  { id: "x", label: "X" },
];

function filterTabLabel(id: SourceFilter): string {
  if (id === "all") return t("videos.filter.all");
  if (id === "local") return t("videos.filter.local");
  if (id === "youtube") return "YouTube";
  return "X";
}

function sourceLabel(source: string): string {
  if (source === "youtube") return "YouTube";
  if (source === "x") return "X";
  return t("common.local");
}

function VideoCard(props: {
  item: VideoItem;
  cardWidth: () => number;
  thumbHeight: () => number;
}) {
  const item = props.item;
  const progressRatio =
    item.durationSecs > 0
      ? Math.min(1, Math.max(0, item.lastPositionSecs / item.durationSecs))
      : 0;

  const cardSurface = (
    <View
      testID={`video-card-${item.id}`}
      onPress={() => openVideo(item.id)}
      class="transition-colors duration-150"
      style={{
        ...glassSurfaceStyle("card"),
        width: props.cardWidth(),
        backgroundColor: palette.cardBg,
        borderColor: palette.cardBorder,
        borderWidth: 1,
        borderRadius: isLiquidGlass() ? 16 : 11,
        overflow: "hidden",
        cursor: "pointer",
      }}
    >
      {/* 16:9 Thumbnail */}
      <View
        style={{
          width: "100%",
          height: props.thumbHeight(),
          backgroundColor: "#141513",
          position: "relative",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {item.coverUrl ? (
          <Image
            src={item.coverUrl}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
            }}
          />
        ) : (
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              backgroundColor: "#262825",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="play" size={18} color={palette.amber} />
          </View>
        )}

        {/* Source pill */}
        <View
          style={{
            position: "absolute",
            top: 8,
            left: 8,
            backgroundColor: "rgba(18, 19, 17, 0.82)",
            borderRadius: 5,
            paddingLeft: 7,
            paddingRight: 7,
            paddingTop: 2,
            paddingBottom: 2,
          }}
        >
          <Text style={{ color: "#F2F2F7", fontSize: 10.5, fontWeight: "600" }}>
            {sourceLabel(item.source)}
          </Text>
        </View>

        {/* Subtitle indicator */}
        {item.subtitleFile ? (
          <View
            style={{
              position: "absolute",
              top: 8,
              right: 8,
              backgroundColor: "rgba(212, 134, 27, 0.90)",
              borderRadius: 5,
              paddingLeft: 6,
              paddingRight: 6,
              paddingTop: 2,
              paddingBottom: 2,
            }}
          >
            <Text style={{ color: "#FFFFFF", fontSize: 10, fontWeight: "700" }}>
              CC
            </Text>
          </View>
        ) : null}

        {/* Duration badge */}
        {item.durationSecs > 0 ? (
          <View
            style={{
              position: "absolute",
              bottom: 8,
              right: 8,
              backgroundColor: "rgba(15, 16, 14, 0.85)",
              borderRadius: 5,
              paddingLeft: 6,
              paddingRight: 6,
              paddingTop: 2,
              paddingBottom: 2,
            }}
          >
            <Text style={{ color: "#FFFFFF", fontSize: 11, fontWeight: "600" }}>
              {formatDuration(item.durationSecs)}
            </Text>
          </View>
        ) : null}

        {/* Watch progress bar */}
        {progressRatio > 0.02 ? (
          <View
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              height: 3,
              backgroundColor: "rgba(255, 255, 255, 0.14)",
            }}
          >
            <View
              style={{
                width: `${Math.round(progressRatio * 100)}%`,
                height: 3,
                backgroundColor: palette.amber,
              }}
            />
          </View>
        ) : null}
      </View>

      {/* Card Body */}
      <View style={{ padding: 12, gap: 5 }}>
        <Text
          class="line-clamp-2"
          style={{
            color: palette.textPrimary,
            fontSize: 13.5,
            fontWeight: "600",
            lineHeight: 18,
            minHeight: 36,
          }}
        >
          {item.title}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {item.width > 0 && item.height > 0 ? (
            <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>
              {`${item.width}×${item.height}`}
            </Text>
          ) : null}
          <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>
            {formatBytes(item.fileSizeBytes)}
          </Text>
        </View>
      </View>
    </View>
  );

  return (
    <ContextMenu
      trigger={cardSurface}
      popupClass="transition-all duration-150"
      popupStartingClass="opacity-0 scale-95"
      popupEndingClass="opacity-0 scale-95"
      popupStyle={{
        ...glassSurfaceStyle("popup"),
        minWidth: 185,
        backgroundColor: palette.popupBg,
        borderColor: palette.popupBorder,
        borderWidth: 1,
        borderRadius: 10,
        padding: 4,
        gap: 2,
      }}
    >
      <MenuItem
        onSelect={() => openVideo(item.id)}
        class="hover:bg-[#2F322D] focus:bg-[#2F322D]"
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingLeft: 10,
          paddingRight: 10,
          paddingTop: 7,
          paddingBottom: 7,
          borderRadius: 6,
          cursor: "pointer",
        }}
      >
        <Icon name="play" size={13} color={palette.textSecondary} />
        <Text style={{ color: palette.textPrimary, fontSize: 12.5 }}>
          {t("videos.ctx.play")}
        </Text>
      </MenuItem>
      <MenuItem
        onSelect={() => {
          void revealVideoFolder(item.id);
        }}
        class="hover:bg-[#2F322D] focus:bg-[#2F322D]"
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingLeft: 10,
          paddingRight: 10,
          paddingTop: 7,
          paddingBottom: 7,
          borderRadius: 6,
          cursor: "pointer",
        }}
      >
        <Icon name="folder" size={13} color={palette.textSecondary} />
        <Text style={{ color: palette.textPrimary, fontSize: 12.5 }}>
          {t("videos.ctx.reveal", { fm: fileManagerLabel })}
        </Text>
      </MenuItem>
      <MenuSeparator
        style={{
          height: 1,
          backgroundColor: palette.divider,
          marginTop: 3,
          marginBottom: 3,
        }}
      />
      <MenuItem
        onSelect={() => {
          void confirmAndDeleteVideo(item);
        }}
        class="hover:bg-[#3A2222] focus:bg-[#3A2222]"
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingLeft: 10,
          paddingRight: 10,
          paddingTop: 7,
          paddingBottom: 7,
          borderRadius: 6,
          cursor: "pointer",
        }}
      >
        <Icon name="trash" size={13} color="#FCA5A5" />
        <Text style={{ color: "#FCA5A5", fontSize: 12.5 }}>
          {t("videos.ctx.trash")}
        </Text>
      </MenuItem>
    </ContextMenu>
  );
}

export function AllVideosPage() {
  const query = signal("");
  const sourceFilter = signal<SourceFilter>("all");
  const gridWidth = signal(0);

  const GRID_GAP = 16;
  const MIN_CARD_WIDTH = 236;

  const gridMetrics = () => {
    const w = gridWidth();
    if (w <= 0) return { cardWidth: 268, thumbHeight: 151 };
    const cols = Math.max(
      1,
      Math.floor((w + GRID_GAP) / (MIN_CARD_WIDTH + GRID_GAP)),
    );
    const cardWidth = Math.max(
      180,
      Math.floor((w - GRID_GAP * (cols - 1) - 1) / cols),
    );
    const thumbHeight = Math.round((cardWidth * 9) / 16);
    return { cardWidth, thumbHeight };
  };

  const cardWidth = () => gridMetrics().cardWidth;
  const thumbHeight = () => gridMetrics().thumbHeight;

  const filteredVideos = () => {
    const q = query().trim().toLowerCase();
    const src = sourceFilter();
    return videos().filter((v) => {
      if (src !== "all" && v.source !== src) return false;
      if (q && !v.title.toLowerCase().includes(q)) return false;
      return true;
    });
  };

  return (
    <View
      onLayout={({ bounds }) => {
        const inner = Math.max(0, bounds.size.width - 56);
        if (inner > 0 && Math.abs(inner - gridWidth()) >= 1) {
          gridWidth.set(inner);
        }
      }}
      style={{ flex: 1, backgroundColor: palette.mainBg }}
    >
      {/* Top Toolbar */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingLeft: 28,
          paddingRight: 28,
          paddingTop: 20,
          paddingBottom: 14,
          borderBottomColor: palette.sidebarBorder,
          borderBottomWidth: 1,
          gap: 16,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
          {!sidebarOpen() ? (
            <Button
              testID="videos-sidebar-expand-btn"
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
          <Text
            style={{
              color: palette.textPrimary,
              fontSize: 18,
              fontWeight: "600",
            }}
          >
            {t("videos.title")}
          </Text>
          <View
            style={{
              ...glassSurfaceStyle("button"),
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              backgroundColor: palette.surfaceInset,
              borderRadius: isLiquidGlass() ? 999 : 8,
              padding: 3,
            }}
          >
            {FILTER_TABS.map((tab) => {
              const active = sourceFilter() === tab.id;
              return (
                <Button
                  onPress={() => sourceFilter.set(tab.id)}
                  style={{
                    paddingLeft: 10,
                    paddingRight: 10,
                    paddingTop: 4,
                    paddingBottom: 4,
                    borderRadius: 6,
                    backgroundColor: active ? palette.buttonBg : "transparent",
                  }}
                >
                  <Text
                    style={{
                      color: active ? palette.textPrimary : palette.textMuted,
                      fontSize: 12,
                      fontWeight: active ? "600" : "400",
                    }}
                  >
                    {filterTabLabel(tab.id)}
                  </Text>
                </Button>
              );
            })}
          </View>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Input
            testID="library-search-input"
            value={query()}
            placeholder={t("videos.searchPlaceholder")}
            onChange={({ value }) => query.set(value)}
            style={{
              width: 210,
              color: palette.textPrimary,
              fontSize: 12.5,
              backgroundColor: palette.inputBg,
              borderColor: palette.cardBorder,
              borderWidth: 1,
              borderRadius: 7,
              paddingLeft: 10,
              paddingRight: 10,
              paddingTop: 5,
              paddingBottom: 5,
            }}
          />
          <SubraButton
            testID="refresh-library-btn"
            icon="refresh"
            label={t("common.refresh")}
            onPress={() => refreshLibrary()}
          />
          <Button
            testID="toolbar-import-btn"
            disabled={importingVideos()}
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
                <Text style={{ color: palette.textPrimary, fontSize: 11.5 }}>
                  {t("videos.importTooltip")}
                </Text>
              </Tooltip>
            }
            onPress={() => {
              void importLocalVideos();
            }}
            style={{
              backgroundColor: palette.amber,
              borderRadius: 7,
              paddingLeft: 13,
              paddingRight: 13,
              paddingTop: 6,
              paddingBottom: 6,
            }}
          >
            <Text style={{ color: palette.accentFg, fontSize: 12.5, fontWeight: "700" }}>
              {importingVideos() ? t("videos.importing") : t("videos.importBtn")}
            </Text>
          </Button>
        </View>
      </View>

      {/* Main Content */}
      <Scroll
        style={{ flex: 1 }}
        contentStyle={{
          padding: 28,
          paddingBottom: 48,
        }}
      >
        {filteredVideos().length === 0 ? (
          <View style={{ alignItems: "center", paddingTop: 60 }}>
            <SettingsCard
              style={{
                width: 480,
                padding: 28,
                alignItems: "center",
                gap: 10,
              }}
            >
              <View
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 12,
                  backgroundColor: palette.amberSoftBg,
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: 4,
                }}
              >
                <Icon name="film" size={22} color={palette.amber} />
              </View>
              <Text
                style={{
                  color: palette.textPrimary,
                  fontSize: 16,
                  fontWeight: "600",
                }}
              >
                {videos().length === 0
                  ? t("videos.emptyTitle")
                  : t("videos.noMatchTitle")}
              </Text>
              <Text
                style={{
                  color: palette.textSecondary,
                  fontSize: 12.5,
                  lineHeight: 18,
                  textAlign: "center",
                }}
              >
                {videos().length === 0
                  ? t("videos.emptyDesc", { path: settings().libraryPath })
                  : t("videos.noMatchDesc")}
              </Text>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  marginTop: 10,
                }}
              >
                <Button
                  testID="empty-import-btn"
                  disabled={importingVideos()}
                  onPress={() => {
                    void importLocalVideos();
                  }}
                  style={{
                    backgroundColor: palette.amber,
                    borderRadius: 7,
                    paddingLeft: 14,
                    paddingRight: 14,
                    paddingTop: 7,
                    paddingBottom: 7,
                  }}
                >
                  <Text
                    style={{ color: palette.accentFg, fontSize: 12.5, fontWeight: "700" }}
                  >
                    {importingVideos()
                      ? t("videos.importing")
                      : t("videos.importLocalBtn")}
                  </Text>
                </Button>
                <SubraButton
                  label={t("videos.openLibraryFolder")}
                  onPress={() => {
                    void revealLibraryFolder();
                  }}
                />
              </View>
            </SettingsCard>
          </View>
        ) : (
          <View
            style={{
              width: "100%",
              flexDirection: "row",
              flexWrap: "wrap",
              gap: GRID_GAP,
            }}
          >
            {filteredVideos().map((item) => (
              <VideoCard
                item={item}
                cardWidth={cardWidth}
                thumbHeight={thumbHeight}
              />
            ))}
          </View>
        )}
      </Scroll>
    </View>
  );
}
