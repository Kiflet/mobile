import { desc, eq } from "drizzle-orm";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { move, undo } from "@/actions/move";
import { dismiss } from "@/actions/notices";
import type { Work } from "@/actions/work";
import { ApiError } from "@/api/errors";
import { configOf } from "@/data/config";
import { loadsOf } from "@/data/loads";
import { getMeta, syncStateOf } from "@/data/meta";
import { waitingCount } from "@/data/outbox";
import { diagLog, notices, usage } from "@/data/schema";
import { labelOf, type Config } from "@/domain/config";
import { changePin, requestPinReset, resetPin, signIn, signOut } from "@/session/session";
import { useLive, usePhone, useWork } from "@/state/phone";
import { waitingPositions } from "@/sync/request";

import { AppText } from "./AppText";
import { size, useTheme } from "./theme";

// The sync engine by hand, until the screens are there (docs/migration.md, M2,
// step 6): sign in, see the loads SQLite holds, move one without a signal, and
// send. For us, not for drivers, so its words are only English, and no build
// for the store opens it (app/debug.tsx).
export function Debug() {
  const colors = useTheme();
  const work = useWork();
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.ground }]}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <AppText variant="title" accessibilityRole="header">
          Sync, by hand
        </AppText>
        {work ? <SignedIn work={work} /> : <SignIn />}
        <Log />
      </ScrollView>
    </SafeAreaView>
  );
}

/** Runs what a button starts, and shows what went wrong. */
function useAsk() {
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  async function ask(act: () => Promise<unknown>) {
    setBusy(true);
    setProblem("");
    try {
      await act();
    } catch (error) {
      const code = error instanceof ApiError ? `${error.status} ${error.code}: ` : "";
      setProblem(code + (error instanceof Error ? error.message : String(error)));
    } finally {
      setBusy(false);
    }
  }
  return { ask, busy, problem };
}

function SignIn() {
  const phone = usePhone();
  const { ask, busy, problem } = useAsk();
  const [number, setNumber] = useState("");
  const [pin, setPin] = useState("");
  const [code, setCode] = useState("");
  const start = (signingIn: Promise<string>) =>
    signingIn.then(() => phone.sync.run("asked"));
  return (
    <>
      <Field label="Phone" value={number} onChange={setNumber} />
      <Field label="PIN" value={pin} onChange={setPin} secret />
      <Button
        label="Sign in"
        disabled={busy}
        onPress={() => ask(() => start(signIn(phone, number, pin)))}
      />
      <Button
        label="Text me a code"
        disabled={busy}
        onPress={() => ask(() => requestPinReset(phone, number))}
      />
      <Field label="Code from the SMS" value={code} onChange={setCode} />
      <Button
        label="Set the PIN above, with the code"
        disabled={busy}
        onPress={() => ask(() => start(resetPin(phone, number, code, pin)))}
      />
      <Problem words={problem} />
    </>
  );
}

function SignedIn({ work }: { work: Work }) {
  const phone = usePhone();
  const { driverId } = work;
  const { ask, busy, problem } = useAsk();
  const [pin, setPin] = useState("");
  const [lastMove, setLastMove] = useState<string | null>(null);
  const { config, loads, profile, state, told, waiting, trip } = useLive((db) => ({
    config: configOf(db),
    loads: loadsOf(db, driverId),
    profile: getMeta(db, `profile:${driverId}`),
    state: syncStateOf(db, driverId),
    told: db.select().from(notices).where(eq(notices.driverId, driverId)).all(),
    waiting: waitingCount(db, driverId),
    trip: waitingPositions(db, driverId),
  }));
  const last = state.lastSyncAt ? new Date(state.lastSyncAt).toLocaleTimeString() : "—";

  function go(shipmentId: string, to: string) {
    // A delay or a problem needs a reason; here, the first will do.
    const reasons: Record<string, Config["delay_reasons"]> = {
      delayed: config.delay_reasons,
      issue: config.issue_reasons,
    };
    const reason = reasons[to]?.[0]?.code;
    setLastMove(move(work, { shipmentId, to, reason, place: null }));
  }

  return (
    <>
      <AppText>
        {profile?.name}, {profile?.company}
      </AppText>
      {profile?.must_change_pin && (
        <>
          <Field label="Choose a new PIN" value={pin} onChange={setPin} secret />
          <Button
            label="Change the PIN"
            disabled={busy}
            onPress={() => ask(() => changePin(phone, null, pin))}
          />
        </>
      )}
      <AppText testID="state">
        {`${waiting} waiting, ${trip} positions. Last sync ${last}.`}
        {state.trouble && ` Trouble: ${state.trouble}, ${state.failures} in a row.`}
        {state.weak && " Weak signal."}
      </AppText>
      <View style={styles.row}>
        <Button
          label="Send now"
          disabled={busy}
          onPress={() => ask(() => phone.sync.run("asked"))}
        />
        <Button
          label="Sign out"
          disabled={busy}
          onPress={() => ask(() => signOut(phone))}
        />
        {lastMove && (
          <Button
            label="Undo"
            onPress={() => {
              undo(work, lastMove);
              setLastMove(null);
            }}
          />
        )}
      </View>
      <Problem words={problem} />
      {told.map((notice) => (
        <Card key={notice.id}>
          <AppText color="bad-ink">
            {notice.shipmentRef}:{" "}
            {labelOf(config, "en", notice.kind ?? "refusal", notice.code, notice.message)}
          </AppText>
          <Button label="Dismiss" onPress={() => dismiss(work, notice.id)} />
        </Card>
      ))}
      {loads.map((load) => (
        <Card key={load.id}>
          <AppText variant="heading">{load.ref}</AppText>
          <AppText>
            {labelOf(config, "en", "status", load.status)}
            {load.pending && ", waiting to send"}
            {load.removedReason && `, taken off you: ${load.removedReason}`}
          </AppText>
          <View style={styles.row}>
            {(config.moves[load.status] ?? [])
              // Recording a delivery needs its screen (M5).
              .filter(({ to }) => to !== "delivered")
              .map(({ to, move: words }) => (
                <Button
                  key={words}
                  label={labelOf(config, "en", "move", words)}
                  onPress={() => go(load.id, to)}
                />
              ))}
          </View>
        </Card>
      ))}
    </>
  );
}

function Log() {
  const { log, days } = useLive((db) => ({
    log: db.select().from(diagLog).orderBy(desc(diagLog.seq)).limit(20).all(),
    days: db.select().from(usage).orderBy(desc(usage.day)).limit(3).all(),
  }));
  return (
    <>
      <AppText variant="heading">What happened</AppText>
      {days.map(({ day, bytesUp, bytesDown }) => (
        <AppText key={day} variant="secondary" color="mute">
          {`${day}: ${bytesUp} bytes up, ${bytesDown} down`}
        </AppText>
      ))}
      {log.map(({ seq, at, kind, detail }) => (
        <AppText key={seq} variant="secondary" color="mute">
          {`${at.toLocaleTimeString()} ${kind} ${detail ?? ""}`}
        </AppText>
      ))}
    </>
  );
}

function Problem({ words }: { words: string }) {
  if (!words) return null;
  return (
    <AppText color="bad-ink" accessibilityRole="alert">
      {words}
    </AppText>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  const colors = useTheme();
  const look = { backgroundColor: colors.surface, borderColor: colors.rule };
  return <View style={[styles.card, look]}>{children}</View>;
}

function Button(props: { label: string; onPress(): void; disabled?: boolean }) {
  const colors = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={props.disabled}
      onPress={props.onPress}
      style={[
        styles.button,
        { backgroundColor: colors.green, opacity: props.disabled ? 0.5 : 1 },
      ]}
    >
      <AppText color="on-green">{props.label}</AppText>
    </Pressable>
  );
}

function Field(props: {
  label: string;
  value: string;
  onChange(value: string): void;
  secret?: boolean;
}) {
  const colors = useTheme();
  return (
    <View>
      <AppText variant="secondary">{props.label}</AppText>
      <TextInput
        accessibilityLabel={props.label}
        value={props.value}
        onChangeText={props.onChange}
        secureTextEntry={props.secret}
        keyboardType="phone-pad"
        style={[
          styles.field,
          {
            borderColor: colors.edge,
            backgroundColor: colors.surface,
            color: colors.ink,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  page: { padding: size.padding, gap: size.gap * 2 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: size.gap },
  card: {
    borderWidth: 1,
    borderRadius: size.corner,
    padding: size.padding,
    gap: size.gap,
  },
  button: {
    minHeight: size.target,
    justifyContent: "center",
    paddingHorizontal: size.padding,
    borderRadius: size.corner,
  },
  field: {
    minHeight: size.target,
    borderWidth: 1,
    borderRadius: size.corner,
    paddingHorizontal: size.padding,
    fontSize: 18,
  },
});
