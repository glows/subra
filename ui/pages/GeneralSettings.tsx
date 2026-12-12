import { Scroll, Text, View } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon, type IconName } from "../components/Icon";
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
  applyDownloadedHotUpdate,
  availableHotUpdate,
  checkForAllUpdates,
  checkingUpdates,
  components,
  componentInstallErrors,
  currentDisplayVersion,
  downloadingHotUpdate,
  downloadingModelId,
  hotUpdateProgress,
  hotUpdateReady,
  modelDownloadBytes,
  setupBatchRunning,
  installComponent,
  installingComponentId,
  redetectComponents,
  revealLibraryFolder,
  settings,
  switchLibraryFolder,
  updateSettings,
  updateSettingsDebounced,
} from "../store";
import { t } from "../i18n";
import { palette } from "../theme";

function languageItems() {
  return [
    { value: "system", title: t("general.followSystem") },
    { value: "en", title: "English" },
    { value: "zh-CN", title: "简体中文" },
    { value: "zh-TW", title: "繁體中文" },
    { value: "ja", title: "日本語" },
  ];
}

function themeItems() {
  return [
    { value: "cinema", title: t("general.theme.cinema") },
    { value: "liquid-glass", title: t("general.theme.liquidGlass") },
  ];
}

function ComponentBadge(props: { id: string; installed: boolean }) {
  const iconName: IconName = !props.installed
    ? "alert-circle"
    : props.id === "yt-dlp"
      ? "download"
      : props.id === "ffmpeg"
        ? "film"
        : props.id === "whisper-cli"
          ? "waveform"
          : "sparkles";
  return (
    <View
      style={{
        width: 30,
        height: 30,
        borderRadius: 8,
        backgroundColor: props.installed
          ? palette.greenIconBg
          : palette.amberSoftBg,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon
        name={iconName}
        size={15}
        color={props.installed ? palette.greenIconFg : palette.amber}
      />
    </View>
  );
}

export function GeneralSettings() {
  const installationBusy = () => installingComponentId() !== null || setupBatchRunning() || downloadingModelId() !== null;
  return (
    <Scroll
      style={{
        flex: 1,
        backgroundColor: palette.mainBg,
      }}
      contentStyle={{
        alignItems: "center",
        paddingTop: 28,
        paddingBottom: 48,
        paddingLeft: 32,
        paddingRight: 32,
      }}
    >
      <View style={{ width: "100%", maxWidth: 680 }}>
        {/* Library */}
        <SectionTitle title={t("general.section.library")} marginTop={0} />
        <SettingsCard>
          <SettingsRow
            label={t("general.currentLibrary")}
            right={
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Text style={{ color: palette.textSecondary, fontSize: 12.5 }}>
                  {settings().libraryPath}
                </Text>
                <Button
                  testID="reveal-library-btn"
                  onPress={() => {
                    void revealLibraryFolder();
                  }}
                  style={{ padding: 5, borderRadius: 5 }}
                >
                  <Icon name="folder" size={15} color={palette.textSecondary} />
                </Button>
                <Button
                  testID="switch-library-btn"
                  onPress={() => {
                    void switchLibraryFolder();
                  }}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    paddingLeft: 6,
                    paddingRight: 6,
                    paddingTop: 4,
                    paddingBottom: 4,
                    borderRadius: 6,
                  }}
                >
                  <Text
                    style={{
                      color: palette.textPrimary,
                      fontSize: 13,
                      fontWeight: "500",
                    }}
                  >
                    {t("common.switch")}
                  </Text>
                  <View
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: 10,
                      backgroundColor: palette.buttonBg,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon name="chevron-down" size={12} color={palette.textSecondary} />
                  </View>
                </Button>
              </View>
            }
          />
        </SettingsCard>
        <HelperText text={t("general.libraryHelper")} />

        {/* Language */}
        <SectionTitle title={t("general.section.language")} />
        <SettingsCard>
          <SettingsRow
            label={t("general.appLanguage")}
            right={
              <SubraSelect
                value={settings().appLanguage}
                items={languageItems()}
                accessibilityLabel={t("general.appLanguage")}
                onChange={(value) => updateSettings({ appLanguage: value })}
              />
            }
          />
        </SettingsCard>

        {/* Appearance */}
        <SectionTitle title={t("general.section.appearance")} />
        <SettingsCard>
          <SettingsRow
            label={t("general.appTheme")}
            description={t("general.themeDesc")}
            right={
              <SubraSelect
                value={settings().appTheme}
                items={themeItems()}
                accessibilityLabel={t("general.appTheme")}
                onChange={(value) =>
                  updateSettings({
                    appTheme: value === "liquid-glass" ? "liquid-glass" : "cinema",
                  })
                }
              />
            }
          />
        </SettingsCard>

        {/* Update */}
        <SectionTitle title={t("general.section.update")} />
        <SettingsCard>
          <SettingsRow
            label={t("general.autoCheckUpdates")}
            right={
              <SubraSwitch
                checked={settings().autoCheckUpdates}
                accessibilityLabel={t("general.autoCheckUpdates")}
                onChange={(checked) =>
                  updateSettings({ autoCheckUpdates: checked })
                }
              />
            }
          />
          <CardDivider />
          <SettingsRow
            label={t("general.currentVersion", { version: currentDisplayVersion() })}
            right={
              hotUpdateReady() && availableHotUpdate() ? (
                <Button
                  testID="restart-hot-update-btn"
                  onPress={() => {
                    void applyDownloadedHotUpdate();
                  }}
                  style={{
                    backgroundColor: palette.amber,
                    borderRadius: 7,
                    paddingLeft: 12,
                    paddingRight: 12,
                    paddingTop: 6,
                    paddingBottom: 6,
                  }}
                >
                  <Text
                    style={{
                      color: palette.accentFg,
                      fontSize: 12.5,
                      fontWeight: "700",
                    }}
                  >
                    {t("general.restartToApply", {
                      version: `v${availableHotUpdate()!.version}`,
                    })}
                  </Text>
                </Button>
              ) : (
                <SubraButton
                  testID="check-updates-btn"
                  disabled={checkingUpdates() || downloadingHotUpdate()}
                  label={
                    downloadingHotUpdate()
                      ? `${hotUpdateProgress()}%`
                      : checkingUpdates()
                        ? t("general.checkingUpdates")
                        : t("general.checkUpdates")
                  }
                  onPress={() => {
                    void checkForAllUpdates(false);
                  }}
                />
              )
            }
          />
        </SettingsCard>

        {/* Playback */}
        <SectionTitle title={t("general.section.playback")} />
        <SettingsCard>
          <SettingsRow
            label={t("general.fullscreenOnOpen")}
            right={
              <SubraSwitch
                checked={settings().fullscreenOnOpen}
                accessibilityLabel={t("general.fullscreenOnOpen")}
                onChange={(checked) =>
                  updateSettings({ fullscreenOnOpen: checked })
                }
              />
            }
          />
        </SettingsCard>

        {/* Components */}
        <SectionTitle title={t("general.section.components")} />
        <SettingsCard>
          {components().map((comp, idx) => (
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
                  gap: 12,
                }}
              >
                <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <ComponentBadge id={comp.id} installed={comp.installed} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text
                      style={{
                        color: palette.textPrimary,
                        fontSize: 13.5,
                        fontWeight: "500",
                      }}
                    >
                      {comp.name}
                    </Text>
                    <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>
                      {installingComponentId() === comp.id
                        ? comp.id === "whisper-model"
                          ? `Downloading model… ${(modelDownloadBytes() / 1048576).toFixed(1)} MiB saved`
                          : "Installing… Downloads retry automatically."
                        : comp.installed
                        ? `${comp.version} · ${comp.source}`
                        : `Not installed · ${comp.description || "Required component"}`}
                    </Text>
                    {componentInstallErrors()[comp.id] ? (
                      <Text testID={`component-error-${comp.id}`} style={{ color: palette.amber, fontSize: 11.5 }}>
                        {componentInstallErrors()[comp.id]}
                      </Text>
                    ) : null}
                  </View>
                </View>

                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  {!comp.installed ? (
                    <Button
                      testID={`install-component-${comp.id}`}
                      disabled={installationBusy()}
                      onPress={() => {
                        void installComponent(comp.id, comp.name);
                      }}
                      style={{
                        backgroundColor:
                          installationBusy()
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
                            installationBusy()
                              ? palette.textMuted
                              : palette.accentFg,
                          fontSize: 12.5,
                          fontWeight: "700",
                        }}
                      >
                        {installingComponentId() === comp.id
                          ? t("common.installing")
                          : componentInstallErrors()[comp.id]
                            ? t("common.retry")
                            : t("common.install")}
                      </Text>
                    </Button>
                  ) : (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                      <Text style={{ color: palette.greenIconFg, fontSize: 12, fontWeight: "500" }}>
                        {t("common.ready")}
                      </Text>
                      {comp.id === "yt-dlp" ? (
                        <SubraButton
                          label={
                            installingComponentId() === comp.id
                              ? t("common.updating")
                              : t("common.update")
                          }
                          disabled={installationBusy()}
                          onPress={() => {
                            void installComponent(comp.id, comp.name);
                          }}
                        />
                      ) : null}
                    </View>
                  )}
                </View>
              </View>
            </View>
          ))}
        </SettingsCard>

        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-start",
            justifyContent: "space-between",
            marginTop: 7,
            gap: 16,
          }}
        >
          <Text
            style={{
              flex: 1,
              color: palette.textMuted,
              fontSize: 11.5,
              lineHeight: 16,
            }}
          >
            {t("general.componentsHelper")}
          </Text>
          <Button
            testID="detect-again-btn"
            onPress={() => redetectComponents()}
            style={{ paddingTop: 1, paddingBottom: 1 }}
          >
            <Text
              style={{
                color: palette.blueLink,
                fontSize: 12,
                fontWeight: "500",
              }}
            >
              {t("general.detectAgain")}
            </Text>
          </Button>
        </View>

        {/* Network */}
        <SectionTitle title={t("general.section.network")} />
        <SettingsCard>
          <SettingsRow
            label={t("general.proxyLabel")}
            description={t("general.proxyDesc")}
            right={
              <Input
                value={settings().networkProxy}
                placeholder="http://127.0.0.1:7890"
                onChange={({ value }) => updateSettingsDebounced({ networkProxy: value })}
                style={{
                  width: 220,
                  color: palette.textPrimary,
                  fontSize: 12.5,
                  textAlign: "right",
                  backgroundColor: palette.inputBg,
                  borderColor: palette.cardBorder,
                  borderWidth: 1,
                  borderRadius: 6,
                  paddingLeft: 10,
                  paddingRight: 10,
                  paddingTop: 5,
                  paddingBottom: 5,
                }}
              />
            }
          />
        </SettingsCard>
      </View>
    </Scroll>
  );
}
