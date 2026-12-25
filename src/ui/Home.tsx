import { useState } from "react";
import { useTranslation } from "react-i18next";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { move, undo } from "@/actions/move";
import type { Work } from "@/actions/work";
import { configOf } from "@/data/config";
import { loadsOf } from "@/data/loads";
import { unseenMessages } from "@/data/messages";
import { getMeta, syncStateOf } from "@/data/meta";
import { noticesOf } from "@/data/notices";
import { waitingCount } from "@/data/outbox";
import { sendingOf, sortLoads } from "@/domain/home";
import { useActivity, useLive, usePhone, useWork } from "@/state/phone";
import { useToasts } from "@/state/toast";

import { AppText } from "./AppText";
import { HomeBar } from "./HomeBar";
import { DoneList, NextRow, RoadCard, Rows, type Load } from "./HomeLoads";
import { CallOffice, MessageCard, NoticeCard, PausedBanner } from "./News";
import { Road } from "./Road";
import { SendingPill } from "./SendingPill";
import { size, useTheme } from "./theme";
import { labels } from "./words";

// What a driver sees first and most (docs/design.md, section 4).
export function Home() {
  const work = useWork();
  // For the moment between signing out and the sign-in screen.
  return work && <HomeOf work={work} />;
}

function HomeOf({ work }: { work: Work }) {
  const colors = useTheme();
  const { t, i18n } = useTranslation();
  const phone = usePhone();
  const say = useToasts((toasts) => toasts.say);
  const activity = useActivity();
  const [pulled, setPulled] = useState(false);
  const { driverId } = work;
  const seen = useLive((db) => ({
    config: configOf(db),
    profile: getMeta(db, `profile:${driverId}`),
    state: syncStateOf(db, driverId),
    waiting: waitingCount(db, driverId),
    notices: noticesOf(db, driverId),
    message: unseenMessages(db, driverId)[0],
    // One the office took away, kept for what isn't sent yet, is no longer
    // theirs to drive. Its unfinished delivery comes with M5.
    loads: loadsOf(db, driverId).filter((load) => load.removedReason === null),
  }));
  const { config, profile, state, waiting, message } = seen;
  const { road, next, done } = sortLoads(config, seen.loads);
  const label = labels(config, i18n.language);
  // Due times are told by the server's clock; the phone's may be wrong.
  const now = new Date(phone.now().getTime() + state.clockOffset);
  const officePhone = profile?.office_phone ?? "";

  function go(load: Load, to: string) {
    const id = move(work, { shipmentId: load.id, to, place: null });
    if (!id) return;
    phone.buzz(1);
    say(t("toast.moved", { ref: load.ref, status: label("status", to) }), () => {
      if (!undo(work, id)) say(t("toast.tooLate"));
    });
  }

  /** The next step, unless it is one that asks for more than a tap. */
  function mainMove({ status }: Load) {
    const main = config.moves[status]?.[0];
    const asks = ["delivered", "delayed", "issue"]; // the delivery's screen: M5
    return main && !asks.includes(main.to) ? main : null;
  }

  async function pull() {
    setPulled(true);
    await phone.sync.run("asked");
    setPulled(false);
  }

  return (
    <View style={[styles.screen, { backgroundColor: colors.ground }]}>
      <HomeBar name={profile?.name ?? ""} vehicle={profile?.vehicle ?? ""}>
        <SendingPill
          sending={sendingOf({ waiting, state, ...activity })}
          waiting={waiting}
        />
      </HomeBar>
      <SafeAreaView edges={["bottom", "left", "right"]} style={styles.screen}>
        <ScrollView
          testID="home"
          contentContainerStyle={styles.page}
          refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} />}
        >
          {state.trouble === "paused" && <PausedBanner officePhone={officePhone} />}
          {seen.notices.map((notice) => (
            <NoticeCard key={notice.id} {...{ work, notice, label }} />
          ))}
          {message && <MessageCard work={work} message={message} />}
          {road.length > 0 && (
            <Section title={t("home.road")}>
              {road.map((load) => (
                <RoadCard
                  key={load.id}
                  {...{ load, label, now }}
                  main={mainMove(load)}
                  onMove={(to) => go(load, to)}
                />
              ))}
            </Section>
          )}
          {next.length > 0 && (
            <Section title={t("home.next")}>
              <Rows>
                {next.map((load) => (
                  <NextRow key={load.id} {...{ load, label, now }} />
                ))}
              </Rows>
            </Section>
          )}
          {road.length + next.length === 0 && (
            <NoLoads asked={state.lastSyncAt !== null} officePhone={officePhone} />
          )}
          {done.length > 0 && <DoneList loads={done} {...{ label, now }} />}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <AppText variant="heading" accessibilityRole="header">
        {title}
      </AppText>
      {children}
    </View>
  );
}

/** An open road; until the first sync is over, nobody knows whether it is. */
function NoLoads({ asked, officePhone }: { asked: boolean; officePhone: string }) {
  const { t } = useTranslation();
  return (
    <View style={styles.empty}>
      <Road at={12} />
      <View style={styles.words}>
        <AppText variant="title" accessibilityRole="header">
          {t(asked ? "home.empty" : "home.fetching")}
        </AppText>
        <AppText color="mute">
          {t(asked ? "home.emptyHelp" : "home.fetchingHelp")}
        </AppText>
      </View>
      <CallOffice number={officePhone} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  page: { padding: 14, paddingTop: size.padding, paddingBottom: 96, gap: 18 },
  section: { gap: size.gap + 2 },
  empty: { gap: 24, paddingTop: size.gap + size.grid },
  words: { gap: size.gap },
});
