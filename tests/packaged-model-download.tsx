// Smoke-test entry for a COPY of the packaged app, with isolated APPDATA.
// The executable stays byte-for-byte identical to the delivered Subra.exe.
import { mount, Text, View } from "nsh";
import { SubraConfig, SubraSpeech } from "subra/native";
import {
  downloadWhisperModel,
  modelDownloadBytes,
  modelDownloadError,
} from "../ui/store";

mount(() => (
  <View style={{ flex: 1, padding: 24 }}>
    <Text>Packaged Subra model download verification</Text>
    <Text>{`${modelDownloadBytes()} bytes saved`}</Text>
    <Text>{modelDownloadError()}</Text>
  </View>
));

void (async () => {
  const startedAt = new Date().toISOString();
  let ok = false;
  let error = "";
  try {
    ok = await downloadWhisperModel("tiny", "Tiny");
    error = modelDownloadError();
  } catch (cause) {
    error = String(cause);
  }
  SubraConfig.saveSettings(JSON.stringify({
    verification: {
      ok,
      error,
      modelId: "tiny",
      bytes: Number(SubraSpeech.modelDownloadBytes("tiny")),
      installedModels: JSON.parse(SubraSpeech.listDownloadedModels()),
      startedAt,
      finishedAt: new Date().toISOString(),
    },
  }));
})();
