import { Image, Text, View } from "nsh";
import { Button, Tooltip } from "nsh/base";
import { titleBar } from "nsh/desktop";
import appIcon from "../../assets/icon.png";
import { t } from "../i18n";
import {
  activeRoute,
  closeVideo,
  SIDEBAR_WIDTH,
  settings,
  showToast,
  sidebarMounted,
  sidebarProgress,
  sidebarRenderedWidth,
  switchLibraryFolder,
  toggleSidebar,
  updateSettings,
  videos,
} from "../store";
import { glassSurfaceStyle, isLiquidGlass, palette } from "../theme";
import type { NavRoute } from "../types";
import { Icon, type IconName } from "./Icon";

interface NavItemProps {
  route: NavRoute;
  icon: IconName;
  label: string;
  badge?: string;
}

function NavItem(props: NavItemProps) {
  const isActive = () => activeRoute() === props.route;
  return (
    <View
      testID={`nav-${props.route}`}
      desktop={{ windowDrag: false }}
      onPress={() => {
        closeVideo();
        activeRoute.set(props.route);
      }}
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingLeft: 10,
        paddingRight: 10,
        paddingTop: 7,
        paddingBottom: 7,
        borderRadius: 8,
        cursor: "pointer",
        backgroundColor: isActive() ? palette.sidebarActiveBg : "transparent",
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 9,
          pointerEvents: "none",
        }}
      >
        <View style={{ width: 16, alignItems: "center", justifyContent: "center" }}>
          <Icon
            name={props.icon}
            size={15}
            color={isActive() ? palette.amber : palette.textSecondary}
          />
        </View>
        <Text
          style={{
            color: isActive() ? palette.textPrimary : palette.navText,
            fontSize: 13,
            fontWeight: isActive() ? "600" : "400",
          }}
        >
          {props.label}
        </Text>
      </View>
      {props.badge ? (
        <Text
          style={{
            color: palette.textMuted,
            fontSize: 12,
            pointerEvents: "none",
          }}
        >
          {props.badge}
        </Text>
      ) : null}
    </View>
  );
}

function SidebarSection(props: { label: string }) {
  return (
    <Text
      style={{
        color: palette.textSection,
        fontSize: 11,
        fontWeight: "600",
        paddingLeft: 10,
        marginTop: 18,
        marginBottom: 6,
      }}
    >
      {props.label}
    </Text>
  );
}

export function Sidebar() {
  const topInset = () => Math.max(titleBar().height, 36);

  return (
    <View
      style={{
        ...glassSurfaceStyle("sidebar"),
        width: sidebarRenderedWidth(),
        flexShrink: 0,
        overflow: "hidden",
        backgroundColor: palette.sidebarBg,
        borderRightColor: palette.sidebarBorder,
        borderRightWidth: sidebarRenderedWidth() > 0.5 ? 1 : 0,
        pointerEvents: sidebarProgress() > 0.05 ? "auto" : "none",
      }}
    >
      <View
        style={{
          width: SIDEBAR_WIDTH,
          flex: 1,
          paddingLeft: 10,
          paddingRight: 10,
          paddingBottom: 12,
          justifyContent: "space-between",
          opacity: Math.min(1, sidebarProgress() * 1.15),
          transform: [
            {
              translateX: (1 - sidebarProgress()) * -16,
            },
          ],
        }}
      >
      {/* Top draggable area + Library switcher + Nav groups */}
      <View>
        <View
          desktop={{ windowDrag: true }}
          style={{
            height: topInset(),
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "flex-end",
          }}
        >
          <View
            desktop={{ windowDrag: false }}
            style={{ flexDirection: "row", alignItems: "center", gap: 2 }}
          >
            <Button
              testID="sidebar-theme-toggle-btn"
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
                    {isLiquidGlass()
                      ? t("general.theme.cinema")
                      : t("general.theme.liquidGlass")}
                  </Text>
                </Tooltip>
              }
              onPress={() => {
                const next =
                  settings().appTheme === "liquid-glass"
                    ? "cinema"
                    : "liquid-glass";
                updateSettings({ appTheme: next });
              }}
              style={{
                padding: 5,
                borderRadius: 6,
                backgroundColor: "transparent",
              }}
            >
              <Icon
                name="sparkles"
                size={14}
                color={isLiquidGlass() ? palette.amber : palette.textMuted}
              />
            </Button>
            <Button
              testID="sidebar-collapse-btn"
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
                    {t("sidebar.hide")}
                  </Text>
                </Tooltip>
              }
              onPress={toggleSidebar}
              style={{
                padding: 5,
                borderRadius: 6,
                backgroundColor: "transparent",
              }}
            >
              <Icon name="panel-left" size={14} color={palette.textMuted} />
            </Button>
          </View>
        </View>

        {/* Library Switcher */}
        <View
          testID="library-switcher"
          desktop={{ windowDrag: false }}
          onPress={() => {
            void switchLibraryFolder();
          }}
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingLeft: 6,
            paddingRight: 8,
            paddingTop: 6,
            paddingBottom: 6,
            borderRadius: 9,
            marginBottom: 4,
            cursor: "pointer",
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 9,
              pointerEvents: "none",
            }}
          >
            <Image
              src={appIcon}
              style={{
                width: 28,
                height: 28,
                borderRadius: 7,
              }}
            />
            <View style={{ gap: 1 }}>
              <Text
                style={{
                  color: palette.textPrimary,
                  fontSize: 13,
                  fontWeight: "600",
                }}
              >
                {t("sidebar.libraryTitle")}
              </Text>
              <Text style={{ color: palette.textMuted, fontSize: 11 }}>
                {videos().length === 1
                  ? t("sidebar.videoCountOne")
                  : t("sidebar.videoCountMany", { count: videos().length })}
              </Text>
            </View>
          </View>
          <Icon name="chevrons-up-down" size={14} color={palette.textMuted} />
        </View>

        {/* Videos */}
        <SidebarSection label={t("sidebar.section.videos")} />
        <View style={{ gap: 2 }}>
          <NavItem
            route="all-videos"
            icon="film"
            label={t("nav.allVideos")}
            badge={String(videos().length)}
          />
          <NavItem route="browse" icon="compass" label={t("nav.browse")} />
        </View>

        {/* Sources */}
        <SidebarSection label={t("sidebar.section.sources")} />
        <View style={{ gap: 2 }}>
          <NavItem route="youtube" icon="youtube" label={t("nav.youtube")} />
          <NavItem route="x" icon="x-social" label={t("nav.x")} />
          <NavItem route="local-import" icon="download" label={t("nav.localImport")} />
        </View>

        {/* Settings */}
        <SidebarSection label={t("sidebar.section.settings")} />
        <View style={{ gap: 2 }}>
          <NavItem route="settings-general" icon="settings" label={t("nav.general")} />
          <NavItem route="settings-speech" icon="waveform" label={t("nav.speech")} />
          <NavItem route="settings-ai" icon="sparkles" label={t("nav.ai")} />
          <NavItem route="settings-translation" icon="languages" label={t("nav.translation")} />
        </View>
      </View>

      {/* Footer: Send Feedback */}
      <View
        testID="send-feedback"
        desktop={{ windowDrag: false }}
        onPress={() => showToast(t("toast.feedbackSoon"), "info")}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingLeft: 12,
          paddingRight: 12,
          paddingTop: 10,
          paddingBottom: 10,
          borderRadius: 10,
          borderColor: palette.sidebarBorder,
          borderWidth: 1,
          backgroundColor: palette.feedbackBg,
          cursor: "pointer",
        }}
      >
        <Icon name="mail" size={16} color={palette.textSecondary} />
        <View style={{ gap: 1, pointerEvents: "none" }}>
          <Text
            style={{
              color: palette.textPrimary,
              fontSize: 12.5,
              fontWeight: "600",
            }}
          >
            {t("sidebar.feedbackTitle")}
          </Text>
          <Text style={{ color: palette.textMuted, fontSize: 11 }}>
            {t("sidebar.feedbackSub")}
          </Text>
        </View>
      </View>
      </View>
    </View>
  );
}
