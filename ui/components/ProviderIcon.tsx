import { Image, type ImageAsset, Text, View } from "nsh";
import anthropic from "../../assets/providers/anthropic.svg";
import deepseek from "../../assets/providers/deepseek.svg";
import gemini from "../../assets/providers/gemini.svg";
import groq from "../../assets/providers/groq.svg";
import kimi from "../../assets/providers/kimi.svg";
import lmstudio from "../../assets/providers/lmstudio.svg";
import mimo from "../../assets/providers/mimo.svg";
import minimax from "../../assets/providers/minimax.svg";
import mistral from "../../assets/providers/mistral.svg";
import ollama from "../../assets/providers/ollama.svg";
import openai from "../../assets/providers/openai.svg";
import openaiCompatible from "../../assets/providers/openai-compatible.svg";
import openrouter from "../../assets/providers/openrouter.svg";
import qwen from "../../assets/providers/qwen.svg";
import siliconflow from "../../assets/providers/siliconflow.svg";
import volcengine from "../../assets/providers/volcengine.svg";
import xai from "../../assets/providers/xai.svg";
import zai from "../../assets/providers/zai.svg";
import zhipu from "../../assets/providers/zhipu.svg";

interface ProviderLogoEntry {
  src: ImageAsset;
  monochrome?: boolean;
  tint?: string;
}

const PROVIDER_LOGOS: Record<string, ProviderLogoEntry> = {
  openai: { src: openai, monochrome: true },
  anthropic: { src: anthropic, monochrome: true, tint: "#E08B63" },
  gemini: { src: gemini },
  deepseek: { src: deepseek },
  openrouter: { src: openrouter, monochrome: true },
  xai: { src: xai, monochrome: true },
  mistral: { src: mistral },
  groq: { src: groq, monochrome: true, tint: "#F56B45" },
  qwen: { src: qwen },
  kimi: { src: kimi },
  zhipu: { src: zhipu },
  zai: { src: zai, monochrome: true },
  volcengine: { src: volcengine },
  siliconflow: { src: siliconflow },
  minimax: { src: minimax },
  mimo: { src: mimo, monochrome: true, tint: "#FF7833" },
  ollama: { src: ollama, monochrome: true },
  lmstudio: { src: lmstudio, monochrome: true, tint: "#A79BF2" },
  "openai-compatible": { src: openaiCompatible, monochrome: true, tint: "#E5A93C" },
};

export function ProviderIcon(props: {
  id: string;
  badgeText: string;
  badgeColor: string;
  size?: number;
}) {
  const box = props.size ?? 22;
  const logoSize = Math.round(box * 0.68);
  const radius = Math.max(6, Math.round(box * 0.27));
  const entry = PROVIDER_LOGOS[props.id];

  if (!entry) {
    return (
      <View
        style={{
          width: box,
          height: box,
          borderRadius: radius,
          backgroundColor: props.badgeColor,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text
          style={{
            color: "#FFFFFF",
            fontSize: Math.max(9.5, Math.round(box * 0.42)),
            fontWeight: "700",
          }}
        >
          {props.badgeText}
        </Text>
      </View>
    );
  }

  return (
    <View
      style={{
        width: box,
        height: box,
        borderRadius: radius,
        backgroundColor: "#262825",
        borderColor: "#353834",
        borderWidth: 1,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Image
        src={entry.src}
        style={{
          width: logoSize,
          height: logoSize,
          ...(entry.monochrome ? { tintColor: entry.tint ?? "#F3F4F1" } : {}),
          pointerEvents: "none",
        }}
      />
    </View>
  );
}
