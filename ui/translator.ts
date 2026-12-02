import { SubraTranslate } from "subra/native";
import { t } from "./i18n";
import type { AiProviderConfig, SubtitleCue, SubraSettings } from "./types";

const TARGET_LANG_LABELS: Record<string, string> = {
  "zh-CN": "Simplified Chinese (简体中文)",
  "zh-TW": "Traditional Chinese (繁體中文)",
  en: "English",
  ja: "Japanese (日本語)",
  ko: "Korean (한국어)",
  es: "Spanish (Español)",
  fr: "French (Français)",
};

function simpleHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function makeCacheKey(
  model: string,
  targetLang: string,
  promptHash: string,
  text: string,
): string {
  return `${model}|${targetLang}|${promptHash}|${text.trim()}`;
}

export function resolveActiveProvider(
  cfg: SubraSettings,
): AiProviderConfig | null {
  const selected = cfg.providers.find(
    (p) => p.id === cfg.selectedProviderId && p.enabled,
  );
  if (selected) return selected;
  return cfg.providers.find((p) => p.enabled) ?? null;
}

function extractJsonCandidate(input: string): string {
  const objStart = input.indexOf("{");
  const objEnd = input.lastIndexOf("}");
  const arrStart = input.indexOf("[");
  const arrEnd = input.lastIndexOf("]");

  const hasObj = objStart !== -1 && objEnd > objStart;
  const hasArr = arrStart !== -1 && arrEnd > arrStart;

  if (hasObj && hasArr) {
    return objStart < arrStart
      ? input.slice(objStart, objEnd + 1)
      : input.slice(arrStart, arrEnd + 1);
  }
  if (hasObj) return input.slice(objStart, objEnd + 1);
  if (hasArr) return input.slice(arrStart, arrEnd + 1);
  return input;
}

function cleanTranslationText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function parseTranslatedBatch(raw: string, expectedCount: number): (string | null)[] {
  const result: (string | null)[] = Array.from({ length: expectedCount }, () => null);
  const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const cleaned = withoutThink
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  if (!cleaned) return result;

  const tryParse = (text: string): unknown => {
    try {
      return JSON.parse(text);
    } catch {
      return undefined;
    }
  };

  let parsed = tryParse(cleaned);
  if (parsed === undefined) {
    const candidate = extractJsonCandidate(cleaned);
    if (candidate !== cleaned) {
      parsed = tryParse(candidate);
    }
  }

  // Shape 1: Array of strings or indexed objects
  const fillFromArray = (arr: unknown[]) => {
    if (arr.length === 0) return;
    // Check if items are indexed objects like { i: 0, t: "..." } or { id/index, translation/text }
    if (arr.every((item) => item && typeof item === "object" && !Array.isArray(item))) {
      let matchedAny = false;
      for (const item of arr as Array<Record<string, unknown>>) {
        const rawIdx = item.i ?? item.index ?? item.id;
        const idx = typeof rawIdx === "number" ? rawIdx : Number(rawIdx);
        const text = cleanTranslationText(
          item.t ?? item.translation ?? item.text ?? item.value,
        );
        if (Number.isInteger(idx) && idx >= 0 && idx < expectedCount && text) {
          result[idx] = text;
          matchedAny = true;
        }
      }
      if (matchedAny) return;
    }

    // Plain array of strings: require exact length match (or single-line) to avoid shifting subtitles
    if (arr.length === expectedCount || expectedCount === 1) {
      for (let i = 0; i < expectedCount && i < arr.length; i++) {
        const text = cleanTranslationText(arr[i]);
        if (text) result[i] = text;
      }
    }
  };

  if (Array.isArray(parsed)) {
    fillFromArray(parsed);
    return result;
  }

  if (parsed && typeof parsed === "object") {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.translations)) {
      fillFromArray(obj.translations);
      return result;
    }

    // Shape 2: Indexed object {"0": "...", "1": "..."} (also tolerate 1-based {"1": "..."})
    const hasZeroKey = Object.prototype.hasOwnProperty.call(obj, "0");
    const useOneBased =
      !hasZeroKey &&
      Object.prototype.hasOwnProperty.call(obj, "1") &&
      Object.prototype.hasOwnProperty.call(obj, String(expectedCount));

    for (let i = 0; i < expectedCount; i++) {
      const key = String(useOneBased ? i + 1 : i);
      const text = cleanTranslationText(obj[key]);
      if (text) result[i] = text;
    }
    return result;
  }

  // Fallback for single-line translation when model returns plain text instead of JSON
  if (expectedCount === 1) {
    const single = cleaned.replace(/^["']|["']$/g, "").trim();
    if (single) result[0] = single;
    return result;
  }

  // Fallback for numbered lines ONLY when count matches exactly
  const lines = cleaned
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .map((l) => l.replace(/^\d+[\.\)\]:]\s*/, "").trim());
  if (lines.length === expectedCount) {
    for (let i = 0; i < expectedCount; i++) {
      if (lines[i]) result[i] = lines[i];
    }
  }
  return result;
}

const RETRYABLE_STATUS = new Set([408, 429, 500, 502, 503, 504]);

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error(t("error.translationCancelled")));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error(t("error.translationCancelled")));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function buildProviderHeaders(provider: AiProviderConfig): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (provider.apiKey.trim()) {
    headers["Authorization"] = `Bearer ${provider.apiKey.trim()}`;
  }
  for (const h of provider.customHeaders) {
    if (h.key.trim()) {
      headers[h.key.trim()] = h.value;
    }
  }
  return headers;
}

async function fetchChatCompletion(params: {
  provider: AiProviderConfig;
  body: Record<string, unknown>;
  timeoutMs: number;
  maxRetries?: number;
  signal?: AbortSignal;
}): Promise<string> {
  const { provider, body, timeoutMs, maxRetries = 2, signal } = params;
  const url = `${provider.baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const headers = buildProviderHeaders(provider);
  const payload = JSON.stringify(body);

  let lastError: Error | null = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (signal?.aborted) {
      throw new Error(t("error.translationCancelled"));
    }

    const controller = new AbortController();
    const onParentAbort = () => controller.abort();
    signal?.addEventListener("abort", onParentAbort, { once: true });
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(url, {
        method: "POST",
        headers,
        body: payload,
        signal: controller.signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        const err = new Error(
          `HTTP ${res.status}: ${errText.slice(0, 140) || res.statusText}`,
        );
        if (RETRYABLE_STATUS.has(res.status) && attempt < maxRetries) {
          lastError = err;
          const retryAfter = Number(res.headers.get("retry-after"));
          const delayMs =
            Number.isFinite(retryAfter) && retryAfter > 0
              ? Math.min(15000, retryAfter * 1000)
              : 1000 * (attempt + 1) * 1.5;
          await sleep(delayMs, signal);
          continue;
        }
        throw err;
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = (data?.choices?.[0]?.message?.content ?? "").trim();
      if (!content) {
        throw new Error(t("error.emptyAiResponse"));
      }
      return content;
    } catch (err) {
      if (signal?.aborted) {
        throw new Error(t("error.translationCancelled"));
      }
      const isAbort = err instanceof Error && err.name === "AbortError";
      lastError = isAbort
        ? new Error(t("error.requestTimeout", { secs: Math.round(timeoutMs / 1000) }))
        : err instanceof Error
          ? err
          : new Error(String(err));
      if (attempt < maxRetries) {
        await sleep(1000 * (attempt + 1) * 1.5, signal);
        continue;
      }
      throw lastError;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onParentAbort);
    }
  }

  throw lastError ?? new Error("AI request failed");
}

async function translateBatch(
  provider: AiProviderConfig,
  systemPrompt: string,
  lines: string[],
  contextSummary: string,
  signal?: AbortSignal,
): Promise<(string | null)[]> {
  const indexedInput: Record<string, string> = {};
  for (let i = 0; i < lines.length; i++) {
    indexedInput[String(i)] = lines[i];
  }

  const userPayload = [
    contextSummary ? `Video context:\n${contextSummary}\n` : "",
    lines.length === 1
      ? `Translate the subtitle line below. Return ONLY a JSON object {"0": "translated text"} with no extra text or markdown.`
      : `Translate EVERY subtitle entry below (${lines.length} entries, keys "0" through "${lines.length - 1}").`,
    lines.length > 1
      ? `IMPORTANT: Keep every exact numeric key ("0" to "${lines.length - 1}"). Do NOT merge, skip, or omit any key—even short fragments or interjections. Return ONLY a single valid JSON object mapping each key to its translated string, with no markdown or extra text.`
      : "",
    JSON.stringify(indexedInput),
  ]
    .filter(Boolean)
    .join("\n");

  const body: Record<string, unknown> = {
    model: provider.model,
    temperature: 0.2,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPayload },
    ],
  };

  if (provider.reasoningEffort && provider.reasoningEffort !== "Off") {
    body["reasoning_effort"] = provider.reasoningEffort.toLowerCase();
  }

  const content = await fetchChatCompletion({
    provider,
    body,
    timeoutMs: 45_000,
    maxRetries: 2,
    signal,
  });
  return parseTranslatedBatch(content, lines.length);
}

export async function translateSubtitles(params: {
  libraryPath: string;
  videoId: string;
  videoTitle: string;
  cues: SubtitleCue[];
  settings: SubraSettings;
  signal?: AbortSignal;
  onProgress: (done: number, total: number, updatedCues: SubtitleCue[]) => void;
}): Promise<{
  cues: SubtitleCue[];
  cacheStats: { sentences: number; bytes: number };
  cachedHits: number;
  failedCount: number;
  cancelled: boolean;
  firstError: string;
}> {
  const provider = resolveActiveProvider(params.settings);
  if (!provider) {
    throw new Error(t("error.noAiProvider"));
  }
  if (!provider.baseUrl.trim()) {
    throw new Error(t("error.missingBaseUrl", { name: provider.name }));
  }

  const langLabel =
    TARGET_LANG_LABELS[params.settings.targetLanguage] ??
    params.settings.targetLanguage;
  const systemPrompt = params.settings.translationPrompt.replace(
    /\{\{language\}\}/g,
    langLabel,
  );
  const promptHash = simpleHash(systemPrompt);

  // 1. Lookup cache
  const keys = params.cues.map((c) =>
    makeCacheKey(
      provider.model,
      params.settings.targetLanguage,
      promptHash,
      c.text,
    ),
  );
  const hitsRaw = SubraTranslate.lookupCache(JSON.stringify(keys));
  const hits: Record<string, string> = JSON.parse(hitsRaw || "{}");

  const workingCues: SubtitleCue[] = params.cues.map((c, idx) => ({
    ...c,
    translation: hits[keys[idx]] ?? c.translation ?? "",
  }));

  const pendingIndices: number[] = [];
  let cachedHits = 0;
  for (let i = 0; i < workingCues.length; i++) {
    if (hits[keys[i]]) {
      cachedHits++;
    } else if (workingCues[i].text.trim().length > 0) {
      pendingIndices.push(i);
    }
  }

  const total = workingCues.length;
  let completed = total - pendingIndices.length;
  params.onProgress(completed, total, [...workingCues]);

  // 2. Run concurrent batches + automatic repair passes for any missed/dropped lines
  const contextSummary = params.settings.smartTranslation
    ? `Title: ${params.videoTitle}\nSample lines: ${params.cues
        .slice(0, 6)
        .map((c) => c.text)
        .join(" / ")}`
    : "";

  const newCacheEntries: Record<string, string> = {};
  const concurrency = Math.max(1, Math.min(16, provider.maxConcurrency || 5));
  let firstError = "";
  let translatedNewCount = 0;

  async function runTranslationPass(targetIndices: number[], batchSize: number) {
    if (targetIndices.length === 0 || params.signal?.aborted) return;
    const batches: number[][] = [];
    for (let i = 0; i < targetIndices.length; i += batchSize) {
      batches.push(targetIndices.slice(i, i + batchSize));
    }

    let cursor = 0;
    async function worker() {
      while (cursor < batches.length) {
        if (params.signal?.aborted) break;
        const batchIdx = cursor++;
        const indices = batches[batchIdx];
        const sourceLines = indices.map((i) => workingCues[i].text);
        try {
          const translated = await translateBatch(
            provider!,
            systemPrompt,
            sourceLines,
            contextSummary,
            params.signal,
          );
          let batchFilled = 0;
          for (let j = 0; j < indices.length; j++) {
            const cueIdx = indices[j];
            const tr = translated[j] ?? "";
            if (tr) {
              workingCues[cueIdx] = { ...workingCues[cueIdx], translation: tr };
              newCacheEntries[keys[cueIdx]] = tr;
              translatedNewCount++;
              batchFilled++;
            }
          }
          if (batchFilled > 0) {
            completed += batchFilled;
            params.onProgress(completed, total, [...workingCues]);
          }
        } catch (err) {
          if (params.signal?.aborted) break;
          if (!firstError) {
            firstError = err instanceof Error ? err.message : String(err);
          }
        }
      }
    }

    await Promise.all(
      Array.from(
        { length: Math.min(concurrency, Math.max(1, batches.length)) },
        () => worker(),
      ),
    );
  }

  const remainingMissing = () =>
    pendingIndices.filter((i) => !workingCues[i].translation.trim());

  try {
    // Pass 1: standard batch size (10)
    await runTranslationPass(pendingIndices, 10);

    // Pass 2: smaller batches (4) for any lines skipped/merged or from failed batches
    const afterPass1 = remainingMissing();
    if (afterPass1.length > 0 && !params.signal?.aborted) {
      await runTranslationPass(afterPass1, 4);
    }

    // Pass 3: single-line fallback (1) for any stubborn stragglers
    const afterPass2 = remainingMissing();
    if (afterPass2.length > 0 && !params.signal?.aborted) {
      await runTranslationPass(afterPass2, 1);
    }
  } finally {
    // Always persist any completed translations so quota and progress are never lost
    if (translatedNewCount > 0 || cachedHits > 0) {
      SubraTranslate.saveBilingualSubtitles(
        params.libraryPath,
        params.videoId,
        JSON.stringify(workingCues),
      );
    }
  }

  const failedCount = remainingMissing().length;

  const statsRaw = SubraTranslate.saveCacheEntries(
    JSON.stringify(newCacheEntries),
  );
  const cacheStats = JSON.parse(statsRaw || '{"sentences":0,"bytes":0}') as {
    sentences: number;
    bytes: number;
  };

  if (failedCount > 0 && translatedNewCount === 0 && cachedHits === 0 && !params.signal?.aborted) {
    throw new Error(firstError || t("error.allBatchesFailed"));
  }

  return {
    cues: workingCues,
    cacheStats,
    cachedHits,
    failedCount,
    cancelled: Boolean(params.signal?.aborted),
    firstError,
  };
}

function fmtTimestamp(secs: number): string {
  const total = Math.max(0, Math.floor(secs));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m < 10 ? "0" : ""}${m}:${s < 10 ? "0" : ""}${s}`;
}

export async function summarizeVideoSubtitles(params: {
  libraryPath: string;
  videoId: string;
  videoTitle: string;
  cues: SubtitleCue[];
  settings: SubraSettings;
}): Promise<string> {
  const provider = resolveActiveProvider(params.settings);
  if (!provider) {
    throw new Error(t("error.noAiProvider"));
  }
  if (!provider.baseUrl.trim()) {
    throw new Error(t("error.missingBaseUrl", { name: provider.name }));
  }

  const langLabel =
    TARGET_LANG_LABELS[params.settings.targetLanguage] ??
    params.settings.targetLanguage;

  // Cap transcript length cleanly for context safety while preserving full timeline coverage
  const lines = params.cues
    .filter((c) => c.text.trim().length > 0)
    .map((c) => `[${fmtTimestamp(c.startSecs)}] ${c.text.trim()}`);
  const transcript = lines.join("\n").slice(0, 28000);

  const systemPrompt = `You are a concise, insightful video analyst. Summarize the video transcript in ${langLabel}.
Format your answer clearly in plain readable sections:
1. TL;DR (1-2 sentences)
2. Key Takeaways (3-6 concise bullet points)
3. Timeline Highlights (key moments with [MM:SS] timestamps)`;

  const userPrompt = `Video title: ${params.videoTitle}\n\nTranscript:\n${transcript}`;

  const body: Record<string, unknown> = {
    model: provider.model,
    temperature: 0.3,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
  };
  if (provider.reasoningEffort && provider.reasoningEffort !== "Off") {
    body["reasoning_effort"] = provider.reasoningEffort.toLowerCase();
  }

  const summary = await fetchChatCompletion({
    provider,
    body,
    timeoutMs: 90_000,
    maxRetries: 1,
  });

  SubraTranslate.saveSummary(params.libraryPath, params.videoId, summary);
  return summary;
}
