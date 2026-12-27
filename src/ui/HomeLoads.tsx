import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";

import type { Load } from "@/data/loads";
import { detailsOf, townOf } from "@/domain/details";
import type { Move } from "@/domain/moves";

import { AppText } from "./AppText";
import { DeliveryBegun } from "./DeliveryBegun";
import { Button } from "./Button";
import { Card } from "./Card";
import { Icon } from "./Icon";
import { Priority } from "./Priority";
import { RoadSign } from "./RoadSign";
import { Rows } from "./Rows";
import { Status } from "./Status";
import { size } from "./theme";
import { ToSend } from "./ToSend";
import { dueWords, whenWords, type Labels } from "./words";

type Props = {
  load: Load;
  label: Labels;
  /** The time by the server's clock. */
  now: Date;
  onOpen(): void;
};
/** Whether the driver began to record its delivery. */
type Begun = { begun: boolean };

/** A load on the road: where to, by when, and the one thing to do next. */
export function RoadCard(
  props: Props & Begun & { main: Move | null; onMove(to: string): void },
) {
  const { load, label, now, begun, main, onOpen, onMove } = props;
  const { t } = useTranslation();
  const due = dueWords(t, load.eta, now);
  return (
    <Card style={styles.road}>
      <Pressable accessibilityRole="button" onPress={onOpen}>
        <RoadSign town={townOf(load)} due={due.words} late={due.late} />
        <View style={styles.underSign}>
          <View style={styles.row}>
            <Status code={load.status} label={label("status", load.status)} />
            <Ref load={load} />
          </View>
          {begun && <DeliveryBegun />}
          {load.pending && <ToSend />}
        </View>
      </Pressable>
      {main && (
        <View style={styles.move}>
          <Button
            look="main"
            label={label("move", main.move)}
            onPress={() => onMove(main.to)}
          />
        </View>
      )}
    </Card>
  );
}

/** A load waiting for its driver to set off. */
export function NextRow({ load, label, now, begun, onOpen }: Props & Begun) {
  const { t } = useTranslation();
  const due = dueWords(t, load.eta, now);
  const { consignee_name, customer_name } = detailsOf(load);
  return (
    <Pressable accessibilityRole="button" onPress={onOpen} style={styles.item}>
      <Where load={load} />
      <AppText color="mute">{consignee_name || customer_name}</AppText>
      {due.words && (
        <AppText color={due.late ? "late-ink" : "ink"} style={due.late && styles.bold}>
          {due.words}
        </AppText>
      )}
      <View style={styles.marks}>
        <Status code={load.status} label={label("status", load.status)} />
        <Priority code={load.priority} label={label} />
        {begun && <DeliveryBegun />}
        {load.pending && <ToSend />}
      </View>
    </Pressable>
  );
}

/** A delivery begun on a load that is no longer the driver's, or is over. */
export function UnfinishedRow({ load, label, onOpen }: Omit<Props, "now">) {
  const { t } = useTranslation();
  return (
    <Pressable accessibilityRole="button" onPress={onOpen} style={styles.item}>
      <Where load={load} />
      <AppText color="mute">
        {load.removedReason === null ? label("status", load.status) : t("home.taken")}
      </AppText>
      <View style={styles.marks}>
        <DeliveryBegun />
      </View>
    </Pressable>
  );
}

type DoneProps = Pick<Props, "label" | "now"> & {
  loads: Load[];
  onOpen(load: Load): void;
};

/** The week's finished loads, folded away until the driver wants them. */
export function DoneList({ loads, label, now, onOpen }: DoneProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.done}>
      <Button
        label={t("home.done", { n: String(loads.length) })}
        icon={open ? ChevronUp : ChevronDown}
        expanded={open}
        onPress={() => setOpen(!open)}
      />
      {open && (
        <Rows>
          {loads.map((load) => (
            <Pressable
              accessibilityRole="button"
              key={load.id}
              onPress={() => onOpen(load)}
              style={styles.item}
            >
              <Where load={load} />
              <View style={styles.row}>
                <Status code={load.status} label={label("status", load.status)} />
                <AppText color="mute" style={styles.shrink}>
                  {whenWords(t, load.deliveredAt ?? load.updatedAt, now)}
                </AppText>
              </View>
            </Pressable>
          ))}
        </Rows>
      )}
    </View>
  );
}

function Where({ load }: { load: Load }) {
  const { t } = useTranslation();
  return (
    <View style={styles.row}>
      <AppText style={styles.town}>{t("home.to", { town: townOf(load) })}</AppText>
      <Ref load={load} />
    </View>
  );
}

/** Its reference, and that there is more to see. */
function Ref({ load }: { load: Load }) {
  return (
    <View style={styles.ref}>
      <AppText variant="heading">{load.ref}</AppText>
      <Icon of={ChevronRight} size={22} color="mute" />
    </View>
  );
}

const styles = StyleSheet.create({
  road: { padding: 0 },
  underSign: { padding: size.padding, paddingBottom: 0, gap: size.gap },
  move: { paddingHorizontal: size.padding, paddingBottom: size.padding },
  ref: { flexDirection: "row", alignItems: "center", gap: size.grid },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: size.gap + size.grid,
  },
  marks: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: size.gap + size.grid,
    marginTop: size.grid,
  },
  town: { fontSize: 21, lineHeight: 30, fontWeight: "600", flex: 1 },
  item: { minHeight: size.row, padding: size.padding, gap: 2 },
  bold: { fontWeight: "600" },
  shrink: { flexShrink: 1 },
  done: { gap: size.gap },
});
