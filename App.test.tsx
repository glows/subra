import { expect, open, test } from "nsh/test";

test("renders All Videos, Local Import, and navigates across all 4 settings pages", async () => {
  const app = await open("./App.tsx", {
    width: 1180,
    height: 760,
    colorScheme: "dark",
    locale: "en-US",
  });

  // 1. All Videos (default route)
  expect(app.shows("id:toolbar-import-btn")).toBe(true);

  // 2. YouTube & X download pages
  await app.press("id:nav-youtube");
  expect(app.shows("id:source-fetch-btn-youtube")).toBe(true);
  expect(app.shows("id:source-download-btn-youtube")).toBe(true);

  await app.press("id:nav-x");
  expect(app.shows("id:source-fetch-btn-x")).toBe(true);
  expect(app.shows("id:source-download-btn-x")).toBe(true);

  // 3. Local Import
  await app.press("id:nav-local-import");
  expect(app.shows("id:local-import-pick-btn")).toBe(true);

  // 4. General Settings
  await app.press("id:nav-settings-general");
  expect(app.shows("id:switch-library-btn")).toBe(true);
  expect(app.texts()).toContain("yt-dlp");
  expect(app.texts()).toContain("FFmpeg");

  // 5. Speech Recognition
  await app.press("id:nav-settings-speech");
  expect(app.texts()).toContain("Large v3 Turbo (Compressed)");

  // 6. AI Providers
  await app.press("id:nav-settings-ai");
  expect(app.texts()).toContain("OpenAI Compatible");
  await app.press("id:provider-openai");
  expect(app.texts()).toContain("OpenAI Chat Completions API");

  // 7. Translation
  await app.press("id:nav-settings-translation");
  expect(app.shows("id:translation-prompt-input")).toBe(true);
  expect(app.shows("id:restore-prompt-btn")).toBe(true);
});
