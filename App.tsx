import { mount, Text, View } from "nsh";
import { Button, Toast, ToastStack } from "nsh/base";
import { Application, Window } from "nsh/desktop";
import { Icon } from "./ui/components/Icon";
import { PlaceholderPage } from "./ui/components/PlaceholderPage";
import { Sidebar } from "./ui/components/Sidebar";
import { AiProvidersSettings } from "./ui/pages/AiProvidersSettings";
import { AllVideosPage } from "./ui/pages/AllVideosPage";
import { GeneralSettings } from "./ui/pages/GeneralSettings";
import { LocalImportPage } from "./ui/pages/LocalImportPage";
import { SourceDownloadPage } from "./ui/pages/SourceDownloadPage";
import { SpeechSettings } from "./ui/pages/SpeechSettings";
import { TranslationSettings } from "./ui/pages/TranslationSettings";
import { VideoPlayerPage } from "./ui/pages/VideoPlayerPage";
import {
  activeRoute,
  activeVideoId,
  closeVideo,
  dismissedSetupBanner,
  dismissNewestToast,
  dismissToast,
  installAllMissingComponents,
  installingComponentId,
  downloadingModelId,
  setupBatchRunning,
  setupBatchProgress,
  missingComponents,
  playerFullscreen,
  sidebarOpen,
  toastStackExpanded,
  toasts,
  toggleSidebar,
  type ToastTone,
  videos,
} from "./ui/store";
import { glassSurfaceStyle, isLiquidGlass, palette, rootCanvasStyle } from "./ui/theme";
import { t } from "./ui/i18n";

function MissingComponentsBanner() {
  return (
    <View>
      {missingComponents().length > 0 && !dismissedSetupBanner() ? (
        <View
          testID="missing-components-banner"
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            backgroundColor: "#332615",
            borderBottomColor: "#523B1D",
            borderBottomWidth: 1,
            paddingLeft: 18,
            paddingRight: 18,
            paddingTop: 9,
            paddingBottom: 9,
            gap: 12,
          }}
        >
          <Text style={{ flex: 1, color: "#F6D5A1", fontSize: 12.5 }}>
            {t("banner.missingComponents", {
              names: missingComponents()
                .map((c) => c.name)
                .join(", "),
            })}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View
              onPress={() => {
                if (!installingComponentId() && !setupBatchRunning() && !downloadingModelId()) {
                  void installAllMissingComponents();
                }
              }}
              style={{
                backgroundColor: palette.amber,
                borderRadius: 6,
                paddingLeft: 10,
                paddingRight: 10,
                paddingTop: 4,
                paddingBottom: 4,
                cursor: "pointer",
              }}
            >
              <Text style={{ color: palette.accentFg, fontSize: 12, fontWeight: "700" }}>
                {setupBatchProgress()
                  ? `${setupBatchProgress()!.current}/${setupBatchProgress()!.total} · ${setupBatchProgress()!.name}`
                  : installingComponentId() || downloadingModelId()
                    ? t("banner.installing")
                    : t("banner.installAll")}
              </Text>
            </View>
            <View
              onPress={() => {
                closeVideo();
                activeRoute.set("settings-general");
              }}
              style={{
                backgroundColor: palette.buttonBg,
                borderRadius: 6,
                paddingLeft: 10,
                paddingRight: 10,
                paddingTop: 4,
                paddingBottom: 4,
                cursor: "pointer",
              }}
            >
              <Text style={{ color: palette.textPrimary, fontSize: 12 }}>
                {t("banner.settings")}
              </Text>
            </View>
            <View
              onPress={() => dismissedSetupBanner.set(true)}
              style={{ padding: 4, cursor: "pointer" }}
            >
              <Icon name="x" size={13} color="#C9A56C" />
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function ActivePlayerSlot() {
  const openId = activeVideoId();
  const found = openId ? videos().find((v) => v.id === openId) : null;
  return found ? <VideoPlayerPage video={found} /> : null;
}

function toastAccent(tone: ToastTone): { dot: string; border: string; bg: string } {
  if (isLiquidGlass()) {
    switch (tone) {
      case "success":
        return { dot: "#16A34A", border: "rgba(22, 163, 74, 0.25)", bg: "rgba(255, 255, 255, 0.92)" };
      case "warning":
        return { dot: "#D97706", border: "rgba(217, 119, 6, 0.25)", bg: "rgba(255, 255, 255, 0.92)" };
      case "error":
        return { dot: "#DC2626", border: "rgba(220, 38, 38, 0.25)", bg: "rgba(255, 255, 255, 0.92)" };
      default:
        return { dot: "#0284C7", border: "rgba(15, 23, 42, 0.12)", bg: "rgba(255, 255, 255, 0.92)" };
    }
  }
  switch (tone) {
    case "success":
      return { dot: "#4ADE80", border: "#2F4A36", bg: "#1E2620" };
    case "warning":
      return { dot: palette.amber, border: "#523B1D", bg: "#292319" };
    case "error":
      return { dot: "#F87171", border: "#5A2A2A", bg: "#2B1E1E" };
    default:
      return { dot: "#93C5FD", border: "#40443E", bg: "#262925" };
  }
}

function ToastOverlay() {
  return (
    <View
      style={{
        position: "absolute",
        right: 20,
        bottom: 20,
        width: 340,
      }}
    >
      <ToastStack
        placement="bottomRight"
        closeOnEscape
        onExpandedChange={({ expanded }) => toastStackExpanded.set(expanded)}
        onCancel={() => dismissNewestToast()}
        style={{ width: 340 }}
      >
        {toasts().map((item) => {
          const accent = toastAccent(item.tone);
          return (
            <Toast
              transitionStatus={item.status}
              swipeDirection="right"
              accessibilityLabel={item.message}
              onDismissRequest={() => dismissToast(item.id)}
              class="transition-all duration-200"
              startingClass="opacity-0 translate-y-2"
              endingClass="opacity-0 translate-x-6"
              swipingClass="transition-none"
              style={{
                ...glassSurfaceStyle("popup"),
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                backgroundColor: accent.bg,
                borderColor: accent.border,
                borderWidth: 1,
                borderRadius: 10,
                paddingLeft: 13,
                paddingRight: 11,
                paddingTop: 10,
                paddingBottom: 10,
              }}
            >
              <View
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 4,
                  backgroundColor: accent.dot,
                }}
              />
              <Text
                style={{
                  flex: 1,
                  color: palette.textPrimary,
                  fontSize: 12.5,
                  lineHeight: 17,
                }}
              >
                {item.message}
              </Text>
              <View
                onPress={() => dismissToast(item.id)}
                style={{ padding: 3, cursor: "pointer" }}
              >
                <Icon name="x" size={12} color={palette.textMuted} />
              </View>
            </Toast>
          );
        })}
      </ToastStack>
    </View>
  );
}

function App() {
  return (
    <Window
      id="main"
      title="Subra"
      titleBar={{ style: "hidden", height: 38 }}
      transparent={isLiquidGlass()}
      backdrop={isLiquidGlass() ? "sidebar" : "none"}
      defaultSize={{ width: 1180, height: 760 }}
      minSize={{ width: 920, height: 600 }}
      defaultPosition="center"
      restoreBounds
      ref={(win) => {
        win.show();
        win.focus();
      }}
      onOpenChange={({ open }) => {
        if (!open) Application.quit();
      }}
    >
      <View
        style={{
          flex: 1,
          flexDirection: "row",
          position: "relative",
          ...rootCanvasStyle(),
        }}
      >
        <Sidebar />
        <View style={{ flex: 1, position: "relative" }}>
          {activeVideoId() && playerFullscreen() ? null : <MissingComponentsBanner />}
          {!sidebarOpen() && !activeVideoId() && activeRoute() !== "all-videos" ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                paddingLeft: 24,
                paddingRight: 24,
                paddingTop: 12,
                paddingBottom: 8,
                borderBottomColor: palette.sidebarBorder,
                borderBottomWidth: 1,
                backgroundColor: palette.mainBg,
              }}
            >
              <Button
                testID="sidebar-expand-btn"
                onPress={toggleSidebar}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingLeft: 9,
                  paddingRight: 10,
                  paddingTop: 5,
                  paddingBottom: 5,
                  borderRadius: 7,
                  backgroundColor: palette.buttonBg,
                }}
              >
                <Icon name="panel-left" size={14} color={palette.textPrimary} />
                <Text style={{ color: palette.textPrimary, fontSize: 12, fontWeight: "500" }}>
                  {t("sidebar.show")}
                </Text>
              </Button>
            </View>
          ) : null}
          <View style={{ flex: 1 }}>
            {activeVideoId() ? (
              <ActivePlayerSlot />
            ) : activeRoute() === "all-videos" ? (
              <AllVideosPage />
            ) : activeRoute() === "local-import" ? (
              <LocalImportPage />
            ) : activeRoute() === "settings-general" ? (
              <GeneralSettings />
            ) : activeRoute() === "settings-speech" ? (
              <SpeechSettings />
            ) : activeRoute() === "settings-ai" ? (
              <AiProvidersSettings />
            ) : activeRoute() === "settings-translation" ? (
              <TranslationSettings />
            ) : activeRoute() === "browse" ? (
              <PlaceholderPage
                title={t("nav.browse")}
                subtitle={t("browse.subtitle")}
                nextMilestone="Milestone C · Full-Text Subtitle Search"
              />
            ) : activeRoute() === "youtube" ? (
              <SourceDownloadPage source="youtube" />
            ) : (
              <SourceDownloadPage source="x" />
            )}
          </View>
          <ToastOverlay />
        </View>
      </View>
    </Window>
  );
}

mount(App);
