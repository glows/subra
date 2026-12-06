import { Scroll, Text, View } from "nsh";
import { Button, Tooltip } from "nsh/base";
import { Icon } from "../components/Icon";
import {
  CardDivider,
  DotMeter,
  HelperText,
  SectionTitle,
  SettingsCard,
  SubraButton,
} from "../components/SettingsRow";
import {
  confirmAndDeleteWhisperModel,
  downloadingModelId,
  modelDownloadError,
  modelDownloadBytes,
  downloadWhisperModel,
  settings,
  showToast,
  updateSettings,
} from "../store";
import { t } from "../i18n";
import { palette } from "../theme";
import { WHISPER_MODELS } from "../types";

export function SpeechSettings() {
  const isDownloaded = (id: string) =>
    settings().downloadedWhisperModels.includes(id);

  const selectModel = (id: string) => {
    if (!isDownloaded(id)) {
      showToast(t("toast.downloadModelFirst"), "warning");
      return;
    }
    updateSettings({ selectedWhisperModel: id });
  };

  const downloadModel = (id: string, name: string) => {
    void downloadWhisperModel(id, name);
  };

  const removeModel = (id: string, name: string, sizeLabel: string) => {
    void confirmAndDeleteWhisperModel(id, name, sizeLabel);
  };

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
        <SectionTitle title={t("speech.section.whisper")} marginTop={0} />
        {modelDownloadError() ? (
          <Text testID="model-download-error" style={{ color: palette.amber, fontSize: 12, marginBottom: 12 }}>
            {modelDownloadError()} Retry the download to continue from the saved partial file.
          </Text>
        ) : null}
        <SettingsCard>
          {WHISPER_MODELS.map((model, idx) => {
            const downloaded = isDownloaded(model.id);
            const selected = settings().selectedWhisperModel === model.id;

            return (
              <View>
                {idx > 0 ? <CardDivider /> : null}
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingLeft: 16,
                    paddingRight: 16,
                    paddingTop: 14,
                    paddingBottom: 14,
                    gap: 16,
                  }}
                >
                  {/* Radio + Info */}
                  <Button
                    testID={`whisper-radio-${model.id}`}
                    onPress={() => selectModel(model.id)}
                    style={{
                      flex: 1,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 14,
                    }}
                  >
                    {/* Radio Circle */}
                    <View
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: 9,
                        borderWidth: selected ? 0 : 1.5,
                        borderColor: palette.textMuted,
                        backgroundColor: selected
                          ? palette.amber
                          : "transparent",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {selected ? (
                        <Icon name="check" size={11} color={palette.accentFg} />
                      ) : null}
                    </View>

                    {/* Model details */}
                    <View style={{ flex: 1, gap: 3 }}>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <Text
                          style={{
                            color: palette.textPrimary,
                            fontSize: 13.5,
                            fontWeight: selected ? "600" : "500",
                          }}
                        >
                          {model.name}
                        </Text>
                        {model.recommended ? (
                          <View
                            style={{
                              backgroundColor: palette.amberSoftBg,
                              borderRadius: 5,
                              paddingLeft: 7,
                              paddingRight: 7,
                              paddingTop: 2,
                              paddingBottom: 2,
                            }}
                          >
                            <Text
                              style={{
                                color: palette.amber,
                                fontSize: 10.5,
                                fontWeight: "600",
                              }}
                            >
                              {t("common.recommended")}
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      <Text
                        style={{
                          color: palette.textSecondary,
                          fontSize: 12,
                          lineHeight: 17,
                        }}
                      >
                        {model.description}
                      </Text>

                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 14,
                          marginTop: 2,
                        }}
                      >
                        <DotMeter label={t("speech.speed")} filled={model.speed} />
                        <DotMeter label={t("speech.accuracy")} filled={model.accuracy} />
                        <Text
                          style={{ color: palette.textMuted, fontSize: 11 }}
                        >
                          {model.sizeLabel}
                        </Text>
                      </View>
                    </View>
                  </Button>

                  {/* Right Action */}
                  {downloaded ? (
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 12,
                      }}
                    >
                      <Text
                        style={{
                          color: palette.textSecondary,
                          fontSize: 12,
                        }}
                      >
                        {t("common.downloaded")}
                      </Text>
                      <Button
                        testID={`whisper-remove-${model.id}`}
                        tooltip={
                          <Tooltip
                            placement="left"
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
                            <Text style={{ color: palette.redDanger, fontSize: 11.5 }}>
                              {t("speech.removeTooltip")}
                            </Text>
                          </Tooltip>
                        }
                        onPress={() => removeModel(model.id, model.name, model.sizeLabel)}
                        style={{ padding: 5, borderRadius: 6 }}
                      >
                        <Icon name="trash" size={14} color={palette.textSecondary} />
                      </Button>
                    </View>
                  ) : (
                    <SubraButton
                      testID={`whisper-download-${model.id}`}
                      label={
                        downloadingModelId() === model.id
                          ? `${t("download.downloading")} ${(modelDownloadBytes() / 1048576).toFixed(1)} MiB`
                          : t("common.download")
                      }
                      disabled={downloadingModelId() !== null}
                      onPress={() => downloadModel(model.id, model.name)}
                    />
                  )}
                </View>
              </View>
            );
          })}
        </SettingsCard>
        <HelperText text={t("speech.helper")} />
      </View>
    </Scroll>
  );
}
