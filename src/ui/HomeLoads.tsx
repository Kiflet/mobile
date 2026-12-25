import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import ChevronsUp from "lucide-react-native/icons/chevrons-up";
import Clock from "lucide-react-native/icons/clock";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";

import type { loadsOf } from "@/data/loads";
import type { Config } from "@/domain/config";
import { detailsOf } from "@/domain/details";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { Card } from "./Card";
import { Icon } from "./Icon";
import { RoadSign } from "./RoadSign";
import { Status } from "./Status";
import { size, useTheme } from "./theme";
import { whenWords, type Labels } from "./words";

export type Load = ReturnType<typeof loadsOf>[number];
type Move = Config["moves"][string][number];

type Props = {
  load: Load;
  label: Labels;
  /** The time by the server's clock. */
  now: Date;
};

const townOf = (load: Load) => {
  const { destination_city, destination_address } = detailsOf(load);
  return destination_city || destination_address || load.ref;
};

/** When it is due, and whether that is past. */
function useDue({ load, now }: Pick<Props, "load" | "now">) {
  const { t } = useTranslation();
  if (!load.eta) return { words: null, late: false };
  const late = load.eta < now;
  const when = whenWords(t, load.eta, now);
  return { words: t(late ? "home.wasDue" : "home.due", { when }), late };
}

/** A load on the road: where to, by when, and the one thing to do next. */
export function RoadCard(props: Props & { main: Move | null; onMove(to: string): void }) {
  const { load, label, main, onMove } = props;
  const due = useDue(props);
  return (
    <View>
      <RoadSign town={townOf(load)} due={due.words} late={due.late} />
      <Card style={styles.underSign}>
        <View style={styles.row}>
          <Status code={load.status} label={label("status", load.status)} />
          <AppText variant="heading">{load.ref}</AppText>
        </View>
        {load.pending && <ToSend />}
        {main && (
          <Button
            look="main"
            label={label("move", main.move)}
            onPress={() => onMove(main.to)}
          />
        )}
      </Card>
    </View>
  );
}

/** A load waiting for its driver to set off. */
export function NextRow(props: Props) {
  const { load, label } = props;
  const due = useDue(props);
  const { consignee_name, customer_name } = detailsOf(load);
  return (
    <View accessible style={styles.item}>
      <Where load={load} />
      <AppText color="mute">{consignee_name || customer_name}</AppText>
      {due.words && (
        <AppText color={due.late ? "late-ink" : "ink"} style={due.late && styles.bold}>
          {due.words}
        </AppText>
      )}
      <View style={styles.marks}>
        <Status code={load.status} label={label("status", load.status)} />
        {load.priority !== "normal" && (
          <View style={styles.mark}>
            <Icon of={ChevronsUp} size={18} />
            <AppText variant="secondary" style={[styles.bold, styles.shrink]}>
              {label("priority", load.priority)}
            </AppText>
          </View>
        )}
        {load.pending && <ToSend />}
      </View>
    </View>
  );
}

/** The week's finished loads, folded away until the driver wants them. */
export function DoneList({ loads, label, now }: Omit<Props, "load"> & { loads: Load[] }) {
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
            <View accessible key={load.id} style={styles.item}>
              <Where load={load} />
              <View style={styles.row}>
                <Status code={load.status} label={label("status", load.status)} />
                <AppText color="mute" style={styles.shrink}>
                  {whenWords(t, load.deliveredAt ?? load.updatedAt, now)}
                </AppText>
              </View>
            </View>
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
      <AppText variant="heading">{load.ref}</AppText>
    </View>
  );
}

/** The driver changed it, and the office doesn't know yet. */
function ToSend() {
  const { t } = useTranslation();
  return (
    <View style={styles.mark}>
      <Icon of={Clock} size={18} color="mute" />
      <AppText variant="secondary" color="mute" style={styles.shrink}>
        {t("home.toSend")}
      </AppText>
    </View>
  );
}

/** One card of rows, a line between them. */
export function Rows({ children }: { children: ReactNode[] }) {
  const colors = useTheme();
  return (
    <Card style={styles.rows}>
      {children.map((row, i) => (
        <View key={i} style={i > 0 && [styles.ruled, { borderTopColor: colors.rule }]}>
          {row}
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  underSign: { borderTopLeftRadius: 0, borderTopRightRadius: 0 },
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
  mark: { flexDirection: "row", alignItems: "center", gap: size.grid, flexShrink: 1 },
  town: { fontSize: 21, lineHeight: 30, fontWeight: "600", flex: 1 },
  item: { minHeight: size.row, padding: size.padding, gap: 2 },
  bold: { fontWeight: "600" },
  shrink: { flexShrink: 1 },
  done: { gap: size.gap },
  rows: { padding: 0, gap: 0 },
  ruled: { borderTopWidth: 1 },
});
