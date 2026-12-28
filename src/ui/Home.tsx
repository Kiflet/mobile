import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import type { Work } from "@/actions/work";
import { configOf } from "@/data/config";
import { draftLoads } from "@/data/drafts";
import { loadsOf, type Load } from "@/data/loads";
import { unseenMessages } from "@/data/messages";
import { getMeta, syncStateOf } from "@/data/meta";
import { noticesOf } from "@/data/notices";
import { waitingCount } from "@/data/outbox";
import { sendingOf, sortLoads, warningOf } from "@/domain/home";
import { buttonsFor, DELIVERED, isLeftOver } from "@/domain/moves";
import { useActivity, useLive, usePhone, useServerTime, useWork } from "@/state/phone";

import { AppText } from "./AppText";
import { Banner } from "./Banner";
import { GpsSign } from "./GpsSign";
import { HomeBar } from "./HomeBar";
import { DoneList, NextRow, RoadCard, UnfinishedRow } from "./HomeLoads";
import { CallOffice, MessageCard, NoticeCard } from "./News";
import { Road } from "./Road";
import { Rows } from "./Rows";
import { SendingPill } from "./SendingPill";
import { size, useTheme } from "./theme";
import { useMoves } from "./useMoves";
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
  const router = useRouter();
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
    all: loadsOf(db, driverId),
    begun: draftLoads(db, driverId),
  }));
  const { config, profile, state, waiting, message } = seen;
  // One the office took away, kept for what isn't sent yet, is no longer theirs
  // to drive; a delivery begun on it is still theirs to save.
  const loads = seen.all.filter((load) => load.removedReason === null);
  const { road, next, done } = sortLoads(config, loads);
  const isBegun = (load: Load) => seen.begun.has(load.id);
  const unfinished = seen.all.filter((load) => isBegun(load) && isLeftOver(config, load));
  const label = labels(config, i18n.language);
  const now = useServerTime(driverId);
  const { start } = useMoves(work, config);
  const officePhone = profile?.office_phone ?? "";
  const warning = warningOf({ state, ...activity });

  const open = (id: string) =>
    router.navigate({ pathname: "/loads/[id]", params: { id } });
  const about = loads.find((load) => load.id === message?.shipmentId);
  const reply = (id: string) =>
    router.navigate({ pathname: "/loads/[id]/messages", params: { id } });

  async function pull() {
    setPulled(true);
    await phone.sync.run("asked");
    setPulled(false);
  }

  return (
    <View style={[styles.screen, { backgroundColor: colors.ground }]}>
      <HomeBar
        name={profile?.name ?? ""}
        vehicle={profile?.vehicle ?? ""}
        onMenu={() => router.navigate("/menu")}
      >
        <SendingPill
          sending={sendingOf({ waiting, state, ...activity })}
          waiting={waiting}
          onPress={() => router.navigate("/sending")}
        />
        {activity.recording && (
          <GpsSign
            recording={activity.recording}
            onPress={() => router.navigate("/recording")}
          />
        )}
      </HomeBar>
      <SafeAreaView edges={["bottom", "left", "right"]} style={styles.screen}>
        <ScrollView
          testID="home"
          contentContainerStyle={styles.page}
          refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} />}
        >
          {warning && <Banner {...{ warning, officePhone }} />}
          {seen.notices.map((notice) => (
            <NoticeCard key={notice.id} {...{ work, notice, label }} />
          ))}
          {message && (
            <MessageCard
              {...{ work, message }}
              onReply={about ? () => reply(about.id) : null}
            />
          )}
          {unfinished.length > 0 && (
            <Section title={t("home.unfinished")}>
              <Rows>
                {unfinished.map((load) => (
                  <UnfinishedRow
                    key={load.id}
                    {...{ load, label }}
                    onOpen={() => start(load, DELIVERED)}
                  />
                ))}
              </Rows>
            </Section>
          )}
          {road.length > 0 && (
            <Section title={t("home.road")}>
              {road.map((load) => (
                <RoadCard
                  key={load.id}
                  {...{ load, label, now }}
                  begun={isBegun(load)}
                  main={buttonsFor(config, load.status).main}
                  onOpen={() => open(load.id)}
                  onMove={(to) => start(load, to)}
                />
              ))}
            </Section>
          )}
          {next.length > 0 && (
            <Section title={t("home.next")}>
              <Rows>
                {next.map((load) => (
                  <NextRow
                    key={load.id}
                    {...{ load, label, now }}
                    begun={isBegun(load)}
                    onOpen={() => open(load.id)}
                  />
                ))}
              </Rows>
            </Section>
          )}
          {road.length + next.length === 0 && (
            <NoLoads asked={state.lastSyncAt !== null} officePhone={officePhone} />
          )}
          {done.length > 0 && (
            <DoneList loads={done} {...{ label, now }} onOpen={({ id }) => open(id)} />
          )}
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
