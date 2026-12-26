import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";

import type { Work } from "@/actions/work";
import { configOf } from "@/data/config";
import { dataUsed } from "@/data/diag";
import { getMeta, syncStateOf } from "@/data/meta";
import { smsOffers } from "@/data/sms";
import { waitingOf, type Waiting } from "@/data/waiting";
import { sendingOf } from "@/domain/home";
import { useActivity, useLive, usePhone, useServerTime } from "@/state/phone";
import { waitingPositions } from "@/sync/request";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { ForDriver } from "./ForDriver";
import { CallOffice } from "./News";
import { Page } from "./Page";
import { Rows } from "./Rows";
import { SendBySms } from "./SmsOffer";
import { size } from "./theme";
import { labels, sizeWords, whenWords } from "./words";

// What the driver did that the office doesn't have yet, and why
// (docs/design.md, section 8).
export const Sending = () => <ForDriver show={SendingOf} />;

function SendingOf({ work }: { work: Work }) {
  const { driverId } = work;
  const { t, i18n } = useTranslation();
  const phone = usePhone();
  const activity = useActivity();
  const now = useServerTime(driverId);
  const { config, state, waiting, positions, offers, used, profile } = useLive((db) => ({
    config: configOf(db),
    state: syncStateOf(db, driverId),
    waiting: waitingOf(db, driverId),
    positions: waitingPositions(db, driverId),
    offers: smsOffers(db, driverId, phone.now()),
    used: dataUsed(db, now).today,
    profile: getMeta(db, `profile:${driverId}`),
  }));
  const label = labels(config, i18n.language);
  const n = waiting.length;
  const why = sendingOf({ waiting: n, state, ...activity });
  /** By the server's clock, as every other time the driver sees. */
  const when = (at: number) => whenWords(t, new Date(at + state.clockOffset), now);

  function whatIs(item: Waiting) {
    if (item.kind === "status") return label("status", item.payload.to);
    if (item.kind === "message") return t("queue.message");
    return t("queue.delivery", { n: String(item.photos) });
  }

  return (
    <Page
      title={t("queue.title")}
      foot={
        <Button
          look="main"
          label={t("queue.now")}
          busy={activity.syncing}
          onPress={() => void phone.sync.run("asked")}
        />
      }
    >
      <View accessible accessibilityLiveRegion="polite" style={styles.words}>
        <AppText variant="title">
          {n === 0 && t("queue.none")}
          {n === 1 && t("queue.one")}
          {n > 1 && t("queue.many", { n: String(n) })}
        </AppText>
        <AppText>
          {t(why === "sent" || n === 0 ? "queue.noneHelp" : `queue.${why}`)}
        </AppText>
      </View>
      {why === "paused" && <CallOffice number={profile?.office_phone ?? ""} />}
      {n > 0 && (
        <Rows>
          {waiting.map((item) => {
            const offer = offers.find(({ move }) => move.clientId === item.clientId);
            return (
              <View key={item.clientId} style={styles.row}>
                <View accessible style={styles.item}>
                  <View style={styles.what}>
                    <AppText style={styles.bold}>{whatIs(item)}</AppText>
                    {item.kind === "status" && item.payload.reason !== "" && (
                      <AppText>{label("reason", item.payload.reason)}</AppText>
                    )}
                    {item.kind === "message" && (
                      <AppText numberOfLines={2}>{item.payload.text}</AppText>
                    )}
                    {item.files > 0 && (
                      <AppText color="mute">
                        {t("queue.files", {
                          sent: String(item.filesSent),
                          all: String(item.files),
                        })}
                      </AppText>
                    )}
                    {item.ref !== "" && <AppText color="mute">{item.ref}</AppText>}
                  </View>
                  <AppText color="mute">{when(item.recordedAt.getTime())}</AppText>
                </View>
                {offer && <SendBySms {...{ work, offer, label }} />}
              </View>
            );
          })}
        </Rows>
      )}
      <View>
        <AppText color="mute">
          {state.lastSyncAt === null
            ? t("queue.never")
            : t("queue.last", { when: when(state.lastSyncAt) })}
        </AppText>
        {positions > 0 && (
          <AppText color="mute">{t("queue.positions", { n: String(positions) })}</AppText>
        )}
        <AppText color="mute">{`${t("storage.today")}: ${sizeWords(t, used)}`}</AppText>
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  words: { gap: size.grid },
  row: { padding: size.padding, gap: size.gap + size.grid },
  // The time goes under the rest when both don't fit side by side.
  item: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    columnGap: size.padding,
  },
  what: { flexGrow: 1, flexShrink: 1, flexBasis: 150 },
  bold: { fontWeight: "600" },
});
