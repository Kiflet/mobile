import { CameraView, useCameraPermissions, type FlashMode } from "expo-camera";
import { Redirect } from "expo-router";
import X from "lucide-react-native/icons/x";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { useTranslation } from "react-i18next";
import { AppState, Image, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { addToDraft } from "@/actions/draft";
import { tryNote } from "@/data/diag";
import { draftOf } from "@/data/drafts";
import { settingsOf } from "@/data/settings";
import type { Place } from "@/domain/outbox";
import { useLive, usePhone } from "@/state/phone";
import { LONG_TOAST_MS, useToasts } from "@/state/toast";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { Icon } from "./Icon";
import { Page, useBack } from "./Page";
import { size, themes } from "./theme";
import { useIsOpen } from "./useIsOpen";
import { WithLoad, type OfLoad } from "./WithLoad";

/** The camera's own size to start from: near, but not under, what is kept. */
const pictureSize = (px: number) => `${Math.round(px * 1.6)}x${Math.round(px * 1.2)}`;

const flashes = ["auto", "on", "off"] as const satisfies FlashMode[];

// One photo for a delivery (docs/design.md, section 6). The camera is inside
// Kiflet: a phone short of memory closes an app behind another's camera.
export const Photo = () => <WithLoad show={PhotoOf} withDraft />;

function PhotoOf(props: OfLoad) {
  const { work, load, config } = props;
  // As it was when the camera opened: the photo it takes may be the last.
  const [full] = useState(() => {
    const photos = draftOf(work.db, work.driverId, load.id)?.photos ?? [];
    return photos.length >= config.max_photos;
  });
  if (!full) return <Allowed {...props} />;
  return <Redirect href={{ pathname: "/loads/[id]/deliver", params: { id: load.id } }} />;
}

/** The camera, or what keeps Kiflet from it. */
function Allowed(props: OfLoad) {
  const { t } = useTranslation();
  const phone = usePhone();
  const back = useBack();
  const [allowed, ask, look] = useCameraPermissions();
  const isNew = allowed?.status === "undetermined";

  useEffect(() => {
    if (isNew) void ask();
  }, [isNew, ask]);

  // The driver comes back from the phone's settings.
  useEffect(() => {
    const screen = AppState.addEventListener("change", (state) => {
      if (state === "active") void look();
    });
    return () => screen.remove();
  }, [look]);

  if (allowed?.granted) return <Shots {...props} />;
  if (!allowed || isNew) return <View style={styles.screen} />;
  return (
    <Page
      title={t("deliver.photos")}
      foot={
        <>
          <Button
            look="main"
            label={t(allowed.canAskAgain ? "photo.allow" : "photo.settings")}
            onPress={() => (allowed.canAskAgain ? void ask() : phone.openSettings())}
          />
          <Button label={t("photo.without")} onPress={back} />
        </>
      }
    >
      <AppText variant="title">{t("photo.needed")}</AppText>
    </Page>
  );
}

interface Shot {
  uri: string;
  takenAt: Date;
  place: Promise<Place | null>;
}

function Shots({ work, load, config }: OfLoad) {
  const { t } = useTranslation();
  const phone = usePhone();
  const back = useBack();
  const isOpen = useIsOpen();
  const say = useToasts((toasts) => toasts.say);
  const camera = useRef<ComponentRef<typeof CameraView>>(null);
  const [flash, setFlash] = useState<(typeof flashes)[number]>("auto");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [shot, setShot] = useState<Shot | null>(null);
  const { taken, shares } = useLive((db) => ({
    taken: draftOf(db, work.driverId, load.id)?.photos.length ?? 0,
    shares: settingsOf(db, work.driverId).shareLocation,
  }));

  /** One thing at a time, and nothing that fails closes the app. */
  async function doing(what: () => Promise<void>) {
    setBusy(true);
    try {
      await what();
    } catch (error) {
      tryNote(work.db, work.now(), "photo_failed", String(error));
      if (isOpen()) say(t("deliver.notKept"), undefined, LONG_TOAST_MS);
    } finally {
      setBusy(false);
    }
  }

  const shoot = () =>
    doing(async () => {
      const takenAt = work.now();
      const place = shares
        ? phone.findPlace({ knownS: 60, waitS: 5 })
        : Promise.resolve(null);
      const picture = await camera.current?.takePictureAsync({ pictureRef: true });
      if (!picture) return;
      const to = { maxPx: config.photo_max_px, quality: config.photo_quality };
      setShot({ uri: await phone.media.shrink(picture, to), takenAt, place });
    });

  const keep = ({ uri, takenAt, place }: Shot) =>
    doing(async () => {
      const at = await place;
      const file = await phone.media.keepPhoto(uri, load.id);
      // Gone back meanwhile: the delivery may be saved by now, or cancelled.
      if (!isOpen()) return phone.deleteFiles([file.uri]);
      try {
        addToDraft(work, load.id, { ...file, kind: "photo", takenAt, place: at });
      } catch (error) {
        // Nothing knows of the file: it would stay on the phone for good.
        phone.deleteFiles([file.uri]);
        setShot(null);
        throw error;
      }
      back();
    });

  function retake({ uri }: Shot) {
    phone.deleteFiles([uri]);
    setReady(false);
    setShot(null);
  }

  const next = flashes[(flashes.indexOf(flash) + 1) % flashes.length]!;
  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.bar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("photo.close")}
          onPress={() => {
            // Not one that is being kept: that sees to it itself.
            if (shot && !busy) phone.deleteFiles([shot.uri]);
            back();
          }}
          style={styles.close}
        >
          <Icon of={X} size={28} color="white" />
        </Pressable>
        <AppText color="white" accessibilityRole="header" style={styles.bold}>
          {t("photo.title", { n: String(taken + 1), most: String(config.max_photos) })}
        </AppText>
        {shot ? (
          <View style={styles.close} />
        ) : (
          <Pressable
            accessibilityRole="button"
            onPress={() => setFlash(next)}
            style={styles.flash}
          >
            <AppText color="white">{t(`photo.flash_${flash}`)}</AppText>
          </Pressable>
        )}
      </View>
      {shot ? (
        <>
          <Image
            accessibilityLabel={t("deliver.photo", { n: String(taken + 1) })}
            source={{ uri: shot.uri }}
            resizeMode="contain"
            style={styles.view}
          />
          <View style={styles.choice}>
            <View style={styles.half}>
              <Button
                label={t("photo.retake")}
                busy={busy}
                onPress={() => retake(shot)}
              />
            </View>
            <View style={styles.half}>
              <Button
                look="sign"
                label={t("photo.use")}
                busy={busy}
                onPress={() => void keep(shot)}
              />
            </View>
          </View>
        </>
      ) : (
        <>
          <CameraView
            ref={camera}
            facing="back"
            flash={flash}
            ratio="4:3"
            pictureSize={pictureSize(config.photo_max_px)}
            animateShutter={false}
            onCameraReady={() => setReady(true)}
            onMountError={({ message }) => {
              tryNote(work.db, work.now(), "camera_failed", message);
              say(t("photo.broken"), undefined, LONG_TOAST_MS);
            }}
            style={styles.view}
          />
          <AppText color="white" style={styles.hint}>
            {t("deliver.photosHelp")}
          </AppText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("photo.shoot")}
            accessibilityState={{ disabled: !ready || busy, busy }}
            disabled={!ready || busy}
            onPress={() => void shoot()}
            style={[styles.shutter, (!ready || busy) && styles.dim]}
          >
            <View style={styles.button} />
          </Pressable>
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  // Dark by day too, as every camera: what counts is the picture.
  screen: { flex: 1, backgroundColor: themes.night.road },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: size.grid,
  },
  close: {
    width: size.row,
    height: size.row,
    alignItems: "center",
    justifyContent: "center",
  },
  flash: { minHeight: size.row, justifyContent: "center", paddingHorizontal: 12 },
  bold: { fontWeight: "600" },
  view: { flex: 1 },
  hint: { textAlign: "center", padding: size.padding },
  shutter: {
    alignSelf: "center",
    width: 92,
    height: 92,
    marginBottom: 24,
    padding: 6,
    borderRadius: 46,
    borderWidth: 4,
    borderColor: themes.day.white,
  },
  button: { flex: 1, borderRadius: 36, backgroundColor: themes.day.white },
  dim: { opacity: 0.4 },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: size.gap + 2,
    padding: 14,
  },
  half: { flex: 1 },
});
