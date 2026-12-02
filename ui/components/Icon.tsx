import { Image } from "nsh";
import alertCircle from "../../assets/icons/alert-circle.svg";
import arrowLeft from "../../assets/icons/arrow-left.svg";
import check from "../../assets/icons/check.svg";
import chevronDown from "../../assets/icons/chevron-down.svg";
import chevronsUpDown from "../../assets/icons/chevrons-up-down.svg";
import compass from "../../assets/icons/compass.svg";
import copy from "../../assets/icons/copy.svg";
import download from "../../assets/icons/download.svg";
import film from "../../assets/icons/film.svg";
import folder from "../../assets/icons/folder.svg";
import languages from "../../assets/icons/languages.svg";
import mail from "../../assets/icons/mail.svg";
import maximize from "../../assets/icons/maximize.svg";
import minimize from "../../assets/icons/minimize.svg";
import moreHorizontal from "../../assets/icons/more-horizontal.svg";
import panelLeft from "../../assets/icons/panel-left.svg";
import panelRight from "../../assets/icons/panel-right.svg";
import pause from "../../assets/icons/pause.svg";
import play from "../../assets/icons/play.svg";
import refresh from "../../assets/icons/refresh.svg";
import settings from "../../assets/icons/settings.svg";
import sparkles from "../../assets/icons/sparkles.svg";
import trash from "../../assets/icons/trash.svg";
import waveform from "../../assets/icons/waveform.svg";
import xIcon from "../../assets/icons/x.svg";
import xSocial from "../../assets/icons/x-social.svg";
import youtube from "../../assets/icons/youtube.svg";
import { palette } from "../theme";

const ICONS = {
  "alert-circle": alertCircle,
  "arrow-left": arrowLeft,
  check,
  "chevron-down": chevronDown,
  "chevrons-up-down": chevronsUpDown,
  compass,
  copy,
  download,
  film,
  folder,
  languages,
  mail,
  maximize,
  minimize,
  "more-horizontal": moreHorizontal,
  "panel-left": panelLeft,
  "panel-right": panelRight,
  pause,
  play,
  refresh,
  settings,
  sparkles,
  trash,
  waveform,
  x: xIcon,
  "x-social": xSocial,
  youtube,
} as const;

export type IconName = keyof typeof ICONS;

export function Icon(props: {
  name: IconName;
  size?: number;
  color?: string;
}) {
  const size = props.size ?? 15;
  return (
    <Image
      src={ICONS[props.name]}
      style={{
        width: size,
        height: size,
        tintColor: props.color ?? palette.textSecondary,
        pointerEvents: "none",
      }}
    />
  );
}
