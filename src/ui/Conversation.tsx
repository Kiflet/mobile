import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, TextInput, View } from "react-native";

import { MESSAGE_MOST, sendMessage } from "@/actions/message";
import { markAllSeen } from "@/actions/notices";
import { conversationOf } from "@/data/messages";
import { useLive, usePhone } from "@/state/phone";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { Page } from "./Page";
import { size, type, useTheme } from "./theme";
import { ToSend } from "./ToSend";
import { WithLoad, type OfLoad } from "./WithLoad";
import { messageWords, whenWords } from "./words";

const quick = ["onMyWay", "unloading", "callMe", "roadClosed"] as const;

// What the office and the driver wrote about a load, and what the driver
// writes next (docs/design.md, section 7).
export const Conversation = () => <WithLoad show={ConversationOf} />;

function ConversationOf({ work, load, now }: OfLoad) {
  const { t } = useTranslation();
  const colors = useTheme();
  const phone = usePhone();
  const [words, setWords] = useState("");
  const all = useLive((db) => conversationOf(db, work.driverId, load.id));
  const news = all.some((message) => message.isNew);
  useEffect(() => {
    if (news) markAllSeen(work, load.id);
  }, [news, work, load.id]);

  function send() {
    if (words.trim() === "") return;
    sendMessage(work, load.id, words);
    phone.buzz(1);
    setWords("");
  }

  return (
    <Page
      fromEnd
      title={`${t("messages.title")} · ${load.ref}`}
      foot={
        <View style={styles.write}>
          <TextInput
            multiline
            accessibilityLabel={t("messages.box")}
            placeholder={t("messages.box")}
            placeholderTextColor={colors.mute}
            maxLength={MESSAGE_MOST}
            value={words}
            onChangeText={setWords}
            style={[styles.box, { borderColor: colors.edge, color: colors.ink }]}
          />
          <Button label={t("messages.send")} onPress={send} />
        </View>
      }
    >
      {all.length === 0 && <AppText color="mute">{t("messages.empty")}</AppText>}
      {all.map((message) => {
        const { id, from, at, waiting } = message;
        const when = whenWords(t, at, now);
        return (
          <View accessible key={id} style={[styles.message, from === null && styles.own]}>
            <AppText variant="secondary" color="mute">
              {from === null
                ? t("messages.you", { when })
                : t("messages.from", { from, when })}
            </AppText>
            <View
              style={[
                styles.words,
                { backgroundColor: colors[from === null ? "green-soft" : "surface"] },
              ]}
            >
              <AppText>{messageWords(t, message)}</AppText>
            </View>
            {waiting && <ToSend />}
          </View>
        );
      })}
      <View style={styles.quick}>
        {quick.map((key) => {
          const chip = t(`messages.${key}`);
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              // What is written already stays.
              onPress={() =>
                setWords((written) => [written.trim(), chip].filter(Boolean).join(" "))
              }
              style={[
                styles.chip,
                { borderColor: colors.edge, backgroundColor: colors.surface },
              ]}
            >
              <AppText>{chip}</AppText>
            </Pressable>
          );
        })}
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  message: { maxWidth: "86%", alignSelf: "flex-start", gap: size.grid },
  own: { alignSelf: "flex-end" },
  words: { borderRadius: 12, paddingHorizontal: size.padding, paddingVertical: 12 },
  quick: { flexDirection: "row", flexWrap: "wrap", gap: size.gap, paddingTop: size.gap },
  chip: {
    maxWidth: "100%",
    minHeight: size.target,
    justifyContent: "center",
    paddingHorizontal: size.padding,
    paddingVertical: size.gap,
    borderWidth: 1.5,
    borderRadius: size.target / 2,
  },
  // With large text, the button goes under the box.
  write: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-end",
    justifyContent: "flex-end",
    gap: size.gap + 2,
  },
  box: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 180,
    minHeight: 58,
    maxHeight: 140,
    paddingHorizontal: size.padding,
    paddingVertical: 12,
    fontFamily: type.body.fontFamily,
    fontSize: 19,
    borderWidth: 1.5,
    borderRadius: size.corner,
  },
});
