import {
  useImperativeHandle,
  useRef,
  useState,
  type ComponentRef,
  type Ref,
} from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View, type GestureResponderEvent } from "react-native";
import Svg, { Path } from "react-native-svg";

import { addToDraft, saveDraft } from "@/actions/draft";
import { tryNote } from "@/data/diag";
import { draftOf } from "@/data/drafts";
import { detailsOf } from "@/domain/details";
import { isSigned, pathOf, type Box, type Stroke } from "@/domain/signature";
import { usePhone } from "@/state/phone";
import { LONG_TOAST_MS, useToasts } from "@/state/toast";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { Page, useBack } from "./Page";
import { size, themes } from "./theme";
import { useIsOpen } from "./useIsOpen";
import { WithLoad, type OfLoad } from "./WithLoad";

/** How wide the picture of it is, in pixels. */
const PICTURE_W = 1000;

// The receiver signs with a finger (FR-020). The phone may be turned for it,
// and what is drawn is kept from the first stroke.
export const Signature = () => <WithLoad show={SignatureOf} withDraft />;

function SignatureOf({ work, load }: OfLoad) {
  const { t } = useTranslation();
  const phone = usePhone();
  const back = useBack();
  const isOpen = useIsOpen();
  const say = useToasts((toasts) => toasts.say);
  const pad = useRef<PadRef>(null);
  const [draft] = useState(() => draftOf(work.db, work.driverId, load.id));
  const [strokes, setStrokes] = useState<Stroke[]>(draft?.form.strokes ?? []);
  const [busy, setBusy] = useState(false);
  const name = draft?.form.recipientName.trim();
  const { cargo = "", pieces = "" } = detailsOf(load);

  function draw(now: Stroke[]) {
    setStrokes(now);
    saveDraft(work, load.id, { strokes: now });
  }

  async function done() {
    if (!isSigned(strokes)) return say(t("sign.more"));
    setBusy(true);
    try {
      const takenAt = work.now();
      const file = await phone.media.keepSignature(await pad.current!.toPng(), load.id);
      const signature = { ...file, kind: "signature", takenAt, place: null } as const;
      // Gone back meanwhile: the delivery may be saved by now, or cancelled.
      if (!isOpen()) return phone.deleteFiles([file.uri]);
      let gone = [file.uri];
      try {
        gone = addToDraft(work, load.id, signature);
      } finally {
        // The one it replaces; or this one, when nothing knows of it.
        phone.deleteFiles(gone);
      }
      back();
    } catch (error) {
      tryNote(work.db, work.now(), "signature_failed", String(error));
      say(t("deliver.notKept"), undefined, LONG_TOAST_MS);
      setBusy(false);
    }
  }

  return (
    <Page
      still
      title={t("sign.title")}
      foot={
        <View style={styles.answers}>
          <View style={styles.half}>
            <Button label={t("sign.clear")} busy={busy} onPress={() => draw([])} />
          </View>
          <View style={styles.half}>
            <Button
              look="main"
              label={t("sign.done")}
              busy={busy}
              onPress={() => void done()}
            />
          </View>
        </View>
      }
    >
      <View>
        <AppText>{name ? t("sign.please", { name }) : t("sign.unnamed")}</AppText>
        {(cargo || pieces) !== "" && (
          <AppText color="mute" numberOfLines={1}>
            {[cargo, pieces].filter(Boolean).join(", ")}
          </AppText>
        )}
      </View>
      <Pad ref={pad} strokes={strokes} onDraw={(stroke) => draw([...strokes, stroke])} />
    </Page>
  );
}

interface PadRef {
  /** The drawing as a PNG with nothing behind it, in base64. */
  toPng(): Promise<string>;
}
type PadProps = {
  ref: Ref<PadRef>;
  strokes: Stroke[];
  onDraw(stroke: Stroke): void;
};

function Pad({ ref, strokes, onDraw }: PadProps) {
  const { t } = useTranslation();
  const svg = useRef<ComponentRef<typeof Svg>>(null);
  const [box, setBox] = useState<Box | null>(null);
  /** The stroke under the finger. */
  const [now, setNow] = useState<Stroke | null>(null);
  const drawing = useRef<Stroke | null>(null);

  useImperativeHandle(ref, () => ({
    toPng: () =>
      new Promise((resolve, reject) => {
        if (!box || !svg.current) return reject(new Error("signature: no pad"));
        const height = Math.round((PICTURE_W * box.h) / box.w);
        svg.current.toDataURL(resolve, { width: PICTURE_W, height });
      }),
  }));

  function reach({ nativeEvent }: GestureResponderEvent) {
    if (!box) return;
    const { locationX, locationY } = nativeEvent;
    const point: [number, number] = [
      Math.round(locationX * 10) / 10,
      Math.round(locationY * 10) / 10,
    ];
    drawing.current = {
      ...box,
      points: [...(drawing.current?.points ?? []), point],
    };
    setNow(drawing.current);
  }
  function lift() {
    if (drawing.current) onDraw(drawing.current);
    drawing.current = null;
    setNow(null);
  }

  return (
    <View style={styles.frame}>
      <View style={styles.line} />
      <View
        testID="pad"
        accessible
        accessibilityLabel={t("sign.box")}
        onLayout={({ nativeEvent }) => {
          const { width: w, height: h } = nativeEvent.layout;
          setBox(w > 0 && h > 0 ? { w, h } : null);
        }}
        onStartShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={reach}
        onResponderMove={reach}
        onResponderRelease={lift}
        onResponderTerminate={lift}
        style={styles.pad}
      >
        {box && (
          <Svg
            ref={svg}
            pointerEvents="none"
            width={box.w}
            height={box.h}
            viewBox={`0 0 ${box.w} ${box.h}`}
          >
            {[...strokes, ...(now ? [now] : [])].map((stroke, i) => (
              <Path
                key={i}
                d={pathOf(stroke, box)}
                stroke={themes.day.ink}
                strokeWidth={2.8}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            ))}
          </Svg>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  answers: { flexDirection: "row", alignItems: "center", gap: size.gap + 2 },
  half: { flex: 1 },
  // White by night too: dark ink on paper, as the office sees it. Never taller
  // than two thirds of its width, so that the picture isn't mostly empty.
  frame: {
    flexGrow: 0,
    flexShrink: 1,
    aspectRatio: 1.5,
    maxHeight: "100%",
    minWidth: "100%",
    overflow: "hidden",
    borderWidth: 2,
    borderColor: themes.day.edge,
    borderRadius: 12,
    backgroundColor: themes.day.surface,
  },
  pad: { flex: 1 },
  line: {
    position: "absolute",
    left: 24,
    right: 24,
    bottom: 40,
    height: 2,
    backgroundColor: themes.day.rule,
  },
});
