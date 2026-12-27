import { Redirect, useRouter } from "expo-router";
import Camera from "lucide-react-native/icons/camera";
import PenLine from "lucide-react-native/icons/pen-line";
import X from "lucide-react-native/icons/x";
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  AppState,
  Image,
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type ScrollView,
  type ViewProps,
} from "react-native";

import { deliver } from "@/actions/deliver";
import { dropDraft, removePhoto } from "@/actions/draft";
import { draftOf } from "@/data/drafts";
import { tryNote } from "@/data/diag";
import { settingsOf } from "@/data/settings";
import {
  checkPlace,
  likelyRecipients,
  NAME_MOST,
  NOTES_MOST,
  problemsOf,
  withNote,
  type Problem as Trouble,
} from "@/domain/delivery";
import { detailsOf, townOf } from "@/domain/details";
import { mayDeliver } from "@/domain/moves";
import type { Place } from "@/domain/outbox";
import { useLive, usePhone } from "@/state/phone";
import { LONG_TOAST_MS, useToasts } from "@/state/toast";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { Card } from "./Card";
import { Chips } from "./Chips";
import { Field, Problem } from "./Field";
import { Icon } from "./Icon";
import { Page, useBack } from "./Page";
import { PlaceCard } from "./PlaceCard";
import { size, themes, useTheme } from "./theme";
import { useDraft } from "./useDraft";
import { WithLoad, type OfLoad } from "./WithLoad";

type Part = "place" | "who" | "signature" | "notes";

/** What each problem says, and in which part of the screen. */
const troubles = {
  reason: { part: "place", words: "deliver.needReason" },
  name: { part: "who", words: "deliver.needName" },
  phone: { part: "who", words: "deliver.needPhone" },
  signature: { part: "signature", words: "deliver.needSignature" },
  note: { part: "notes", words: "deliver.needNote" },
} as const satisfies Record<Trouble, { part: Part; words: string }>;

const readyNotes = ["security", "reception", "partial", "damaged"] as const;

// Who received the load, with photos and a signature (docs/design.md, section
// 6). What is written stays on the phone until it is saved or thrown away.
export const Deliver = () => <WithLoad show={DeliverOf} withDraft />;

function DeliverOf(props: OfLoad) {
  const { work, load, config } = props;
  // As it was when the screen opened: saving the delivery changes both.
  const [may] = useState(
    () =>
      draftOf(work.db, work.driverId, load.id) !== null ||
      mayDeliver(config, load.status),
  );
  if (may) return <Form {...props} />;
  return <Redirect href={{ pathname: "/loads/[id]", params: { id: load.id } }} />;
}

function Form({ work, load, config, label }: OfLoad) {
  const { t } = useTranslation();
  const phone = usePhone();
  const router = useRouter();
  const back = useBack();
  const say = useToasts((toasts) => toasts.say);
  const draft = useDraft(work, load.id);
  const { kept, form, change } = draft;
  const shares = useLive((db) => settingsOf(db, work.driverId).shareLocation);
  /** Undefined while the phone is looking. */
  const [place, setPlace] = useState<Place | null>();
  const [asked, setAsked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dropping, setDropping] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const tops = useRef<Partial<Record<Part, number>>>({});
  /** Counts the tries at saving, and whatever gives one up. */
  const tries = useRef(0);

  const [resumed] = useState(kept !== null);
  useEffect(() => {
    if (resumed) say(t("deliver.isBack"));
  }, [resumed, say, t]);

  useEffect(() => {
    if (!shares) return;
    let open = true;
    const look = () =>
      void phone.findPlace({ knownS: 60, waitS: 15 }).then((found) => {
        if (open) setPlace(found);
      });
    look();
    // Back from the maps, the truck is somewhere else.
    const screen = AppState.addEventListener("change", (state) => {
      if (state === "active") look();
    });
    return () => {
      open = false;
      screen.remove();
    };
  }, [phone, shares]);

  useEffect(() => {
    const count = tries;
    return () => void count.current++;
  }, []);

  const details = detailsOf(load);
  const check = !shares
    ? ({ is: "paused" } as const)
    : place === undefined
      ? ({ is: "looking" } as const)
      : checkPlace(details, place);
  const signed = Boolean(kept?.signature);
  const problems = problemsOf(form, { signed, far: check.is === "far" });
  const problem = (is: Trouble) =>
    asked && problems.includes(is) ? t(troubles[is].words) : undefined;

  function placed(part: Part, { nativeEvent }: LayoutChangeEvent) {
    tops.current[part] = nativeEvent.layout.y;
  }
  function show(trouble: Trouble) {
    const y = (tops.current[troubles[trouble].part] ?? 0) - size.padding;
    scroll.current?.scrollTo({ y: Math.max(0, y) });
  }

  /** Stops a try at saving that is still finding where the phone is. */
  function giveUp() {
    tries.current++;
    setSaving(false);
  }

  async function save() {
    setAsked(true);
    // Whether it is far is asked of the phone first: it may have moved.
    const [missing] = problemsOf(form, { signed, far: false });
    if (missing) return show(missing);
    const mine = ++tries.current;
    setSaving(true);
    const found = shares ? await phone.findPlace({ knownS: 10, waitS: 10 }) : null;
    if (mine !== tries.current) return;
    setSaving(false);
    if (shares) setPlace(found);
    // The driver may have typed on meanwhile, or driven on.
    const now = draft.latest();
    const far = checkPlace(details, found).is === "far";
    const [first] = problemsOf(now, { signed, far });
    if (first) return show(first);
    try {
      const locationReason = far ? now.locationReason : "";
      const item = deliver(work, {
        shipmentId: load.id,
        form: { ...now, locationReason },
        place: found,
      });
      draft.end();
      setAsked(false);
      phone.buzz(2);
      router.replace({ pathname: "/loads/[id]/saved", params: { id: load.id, item } });
    } catch (error) {
      tryNote(work.db, work.now(), "delivery_not_saved", String(error));
      say(t("deliver.notKept"), undefined, LONG_TOAST_MS);
    }
  }

  function open(screen: "photo" | "signature") {
    giveUp();
    draft.keep();
    router.navigate({ pathname: `/loads/[id]/${screen}`, params: { id: load.id } });
  }

  function cancel() {
    giveUp();
    draft.keep();
    if (draftOf(work.db, work.driverId, load.id)) setDropping(true);
    else back();
  }

  function drop() {
    draft.end();
    phone.deleteFiles(dropDraft(work, load.id));
    back();
  }

  if (dropping) {
    return (
      <Page
        title={t("deliver.title")}
        foot={
          <>
            <Button
              look="main"
              label={t("deliver.keep")}
              onPress={() => setDropping(false)}
            />
            <Button look="danger" label={t("deliver.drop")} onPress={drop} />
          </>
        }
      >
        <AppText variant="title" accessibilityRole="header">
          {t("deliver.dropTitle")}
        </AppText>
        <AppText>{t("deliver.dropHelp")}</AppText>
      </Page>
    );
  }

  const photos = kept?.photos ?? [];
  const most = config.max_photos;
  const needsSignature = problem("signature");
  return (
    <Page
      title={t("deliver.title")}
      action={{ label: t("deliver.cancel"), onPress: cancel }}
      scroll={scroll}
      foot={
        <Button
          look="main"
          label={t(saving ? "deliver.finding" : "deliver.save")}
          busy={saving}
          onPress={() => void save()}
        />
      }
    >
      <AppText color="mute">
        {t("report.about", { ref: load.ref, town: townOf(load) })}
      </AppText>
      {load.removedReason !== null && (
        <Card background="late-soft">
          <AppText>{t("deliver.taken")}</AppText>
        </Card>
      )}
      <View onLayout={(at) => placed("place", at)}>
        <PlaceCard
          {...{ check, label }}
          reasons={config.location_reasons}
          chosen={form.locationReason}
          onChoose={(locationReason) => change({ locationReason })}
          onGo={() => {
            draft.keep();
            back();
          }}
          problem={problem("reason")}
        />
      </View>
      <Section title={t("deliver.who")} onLayout={(at) => placed("who", at)}>
        <Field
          label={t("deliver.name")}
          value={form.recipientName}
          onChange={(recipientName) => change({ recipientName })}
          maxLength={NAME_MOST}
          autoComplete="off"
          staysPut
          problem={problem("name")}
        />
        <Chips
          label={t("deliver.likely")}
          words={likelyRecipients(details)}
          onChoose={(recipientName) => change({ recipientName })}
        />
        <Field
          label={t("deliver.phone")}
          value={form.recipientPhone}
          onChange={(recipientPhone) => change({ recipientPhone })}
          keyboardType="phone-pad"
          maxLength={20}
          autoComplete="off"
          staysPut
          problem={problem("phone")}
        />
      </Section>
      <Section
        title={t("deliver.photos")}
        extra={t("deliver.of", { n: String(photos.length), most: String(most) })}
      >
        {photos.length === 0 && <AppText color="mute">{t("deliver.photosHelp")}</AppText>}
        {photos.length > 0 && (
          <View style={styles.photos}>
            {photos.map(({ id, uri }, i) => (
              <Thumb
                key={id}
                uri={uri}
                n={String(i + 1)}
                onRemove={() => phone.deleteFiles(removePhoto(work, load.id, id))}
              />
            ))}
          </View>
        )}
        {photos.length < most && (
          <Button
            icon={Camera}
            label={t(photos.length === 0 ? "deliver.take" : "deliver.another")}
            onPress={() => open("photo")}
          />
        )}
      </Section>
      <Section title={t("deliver.signature")} onLayout={(at) => placed("signature", at)}>
        {kept?.signature && (
          <Image
            accessibilityLabel={t("deliver.signature")}
            source={{ uri: kept.signature.uri }}
            resizeMode="contain"
            style={styles.signature}
          />
        )}
        <Button
          icon={PenLine}
          label={t(kept?.signature ? "deliver.signAgain" : "deliver.sign")}
          onPress={() => open("signature")}
        />
        {needsSignature && <Problem words={needsSignature} />}
      </Section>
      <Section title={t("deliver.notes")} onLayout={(at) => placed("notes", at)}>
        <Chips
          label={t("deliver.ready")}
          words={readyNotes.map((note) => t(`deliver.${note}`))}
          onChoose={(words) => change({ notes: withNote(form.notes, words) })}
        />
        <Field
          multiline
          label={t("deliver.notesHelp")}
          value={form.notes}
          onChange={(notes) => change({ notes })}
          maxLength={NOTES_MOST}
          staysPut
          problem={problem("note")}
        />
        {form.notes !== "" && (
          <AppText variant="secondary" color="mute">
            {t("deliver.of", { n: String(form.notes.length), most: String(NOTES_MOST) })}
          </AppText>
        )}
      </Section>
    </Page>
  );
}

type SectionProps = Pick<ViewProps, "onLayout"> & {
  title: string;
  /** Beside the title. */
  extra?: string;
  children: ReactNode;
};

function Section({ title, extra, children, onLayout }: SectionProps) {
  return (
    <Card onLayout={onLayout}>
      <View style={styles.heading}>
        <AppText variant="heading" accessibilityRole="header">
          {title}
        </AppText>
        {extra && <AppText color="mute">{extra}</AppText>}
      </View>
      {children}
    </Card>
  );
}

type ThumbProps = { uri: string; n: string; onRemove(): void };

function Thumb({ uri, n, onRemove }: ThumbProps) {
  const { t } = useTranslation();
  const colors = useTheme();
  return (
    <View style={styles.thumb}>
      <Image
        accessibilityLabel={t("deliver.photo", { n })}
        source={{ uri }}
        style={[styles.picture, { backgroundColor: colors.sunk }]}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("deliver.remove", { n })}
        onPress={onRemove}
        style={[
          styles.remove,
          { backgroundColor: colors.surface, borderColor: colors.edge },
        ]}
      >
        <Icon of={X} size={22} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: size.gap,
  },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: size.gap },
  thumb: { width: "48%", aspectRatio: 1 },
  picture: { width: "100%", height: "100%", borderRadius: 8 },
  remove: {
    position: "absolute",
    top: size.grid,
    right: size.grid,
    width: size.target,
    height: size.target,
    borderRadius: size.target / 2,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  // White by night too: it was signed in dark ink.
  signature: {
    height: 140,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: themes.day.edge,
    backgroundColor: themes.day.surface,
  },
});
