import type { LucideIcon } from "lucide-react-native";
import BatteryLow from "lucide-react-native/icons/battery-low";
import CircleDot from "lucide-react-native/icons/circle-dot";
import MapPinOff from "lucide-react-native/icons/map-pin-off";
import Pause from "lucide-react-native/icons/pause";
import SquareParking from "lucide-react-native/icons/square-parking";
import { useTranslation } from "react-i18next";

import type { Recording } from "@/domain/gps";

import { BarPill } from "./BarPill";

const icons: Record<Recording, LucideIcon> = {
  recording: CircleDot,
  parked: SquareParking,
  saving: BatteryLow,
  paused: Pause,
  denied: MapPinOff,
  imprecise: MapPinOff,
  off: MapPinOff,
  stopped: MapPinOff,
};

type Props = { recording: Recording; onPress(): void };

/** Whether the trip is being recorded (docs/design.md, section 8). */
export function GpsSign({ recording, onPress }: Props) {
  const { t } = useTranslation();
  return (
    <BarPill icon={icons[recording]} words={t(`gps.${recording}`)} {...{ onPress }} />
  );
}
