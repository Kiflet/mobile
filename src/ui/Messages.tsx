import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";

import { markSeen } from "@/actions/notices";
import type { Work } from "@/actions/work";
import { talksOf, type Talk } from "@/data/messages";
import { useLive, useServerTime } from "@/state/phone";

import { AppText } from "./AppText";
import { ForDriver } from "./ForDriver";
import { Page } from "./Page";
import { Rows } from "./Rows";
import { size } from "./theme";
import { messageWords, whenWords } from "./words";

// All that was written, newest first: a line for each load, which opens its
// messages, and in full what has no load to open (docs/design.md, section 7).
export const Messages = () => <ForDriver show={MessagesOf} />;

function MessagesOf({ work }: { work: Work }) {
  const { t } = useTranslation();
  const router = useRouter();
  const now = useServerTime(work.driverId);
  const talks = useLive((db) => talksOf(db, work.driverId));
  // Reading them here is seeing them, and they stay marked while it is open.
  const [news, setNews] = useState<string[]>([]);
  const unread = talks
    .filter((talk) => talk.isNew && talk.shipmentId === null)
    .map(({ message }) => message.id);
  if (unread.some((id) => !news.includes(id))) setNews([...news, ...unread]);
  useEffect(() => {
    for (const id of unread) markSeen(work, id);
  });

  return (
    <Page title={t("menu.messages")}>
      {talks.length === 0 && <AppText color="mute">{t("messages.none")}</AppText>}
      {talks.length > 0 && (
        <Rows>
          {talks.map((talk) => {
            const { shipmentId: id, message } = talk;
            const isNew = talk.isNew || news.includes(message.id);
            const line = <Line talk={{ ...talk, isNew }} now={now} />;
            return id ? (
              <Pressable
                key={message.id}
                accessibilityRole="button"
                onPress={() =>
                  router.navigate({ pathname: "/loads/[id]/messages", params: { id } })
                }
              >
                {line}
              </Pressable>
            ) : (
              <View accessible key={message.id}>
                {line}
              </View>
            );
          })}
        </Rows>
      )}
    </Page>
  );
}

function Line({ talk, now }: { talk: Talk; now: Date }) {
  const { t } = useTranslation();
  const { message, ref, isNew, shipmentId } = talk;
  const when = whenWords(t, message.at, now);
  return (
    <View style={styles.line}>
      <View style={styles.top}>
        <AppText variant="heading">{ref || t("home.fromOffice")}</AppText>
        {isNew && (
          <AppText color="green" style={styles.bold}>
            {t("messages.new")}
          </AppText>
        )}
      </View>
      <AppText variant="secondary" color="mute">
        {message.from === null
          ? t("messages.you", { when })
          : t("messages.from", { from: message.from, when })}
      </AppText>
      <AppText numberOfLines={shipmentId ? 2 : undefined} style={isNew && styles.bold}>
        {messageWords(t, message)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { padding: size.padding, gap: 2 },
  top: { flexDirection: "row", justifyContent: "space-between", gap: size.gap },
  bold: { fontWeight: "600" },
});
