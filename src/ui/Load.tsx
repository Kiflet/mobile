import { useRouter } from "expo-router";
import MessageSquare from "lucide-react-native/icons/message-square";
import Navigation from "lucide-react-native/icons/navigation";
import Phone from "lucide-react-native/icons/phone";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";

import { draftOf } from "@/data/drafts";
import { conversationOf } from "@/data/messages";
import { syncStateOf } from "@/data/meta";
import { smsOffers } from "@/data/sms";
import { isFinished } from "@/domain/config";
import { detailsOf, townOf, wayTo, weightOf, type Details } from "@/domain/details";
import { buttonsFor, reasonsFor } from "@/domain/moves";
import { useLive, usePhone } from "@/state/phone";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { Card } from "./Card";
import { DeliveryBegun } from "./DeliveryBegun";
import { CallOffice } from "./News";
import { Page } from "./Page";
import { Pair } from "./Pair";
import { Plate } from "./Plate";
import { Priority } from "./Priority";
import { RoadSign } from "./RoadSign";
import { Status } from "./Status";
import { SmsOfferCard } from "./SmsOffer";
import { size, useTheme } from "./theme";
import { ToSend } from "./ToSend";
import { useMoves } from "./useMoves";
import { WithLoad, type OfLoad } from "./WithLoad";
import { dueWords, messageWords, whenWords } from "./words";

// One load: where to, whom to call, what it is, and what to do next
// (docs/design.md, section 5).
export const Load = () => <WithLoad show={LoadOf} />;

function LoadOf(props: OfLoad) {
  const { work, load, config, label, now, officePhone } = props;
  const { t } = useTranslation();
  const router = useRouter();
  const phone = usePhone();
  const { start } = useMoves(work, config);
  const details = detailsOf(load);
  const over = isFinished(config, load.status);
  const due = over ? { words: null, late: false } : dueWords(t, load.eta, now);
  const { main, others } = buttonsFor(config, load.status);
  const { begun, offer, clockOffset } = useLive((db) => ({
    begun: draftOf(db, work.driverId, load.id) !== null,
    offer: smsOffers(db, work.driverId, phone.now(), load.id)[0],
    clockOffset: syncStateOf(db, work.driverId).clockOffset,
  }));
  const way = wayTo(details);
  const when = (time: string | Date) => whenWords(t, new Date(time), now);

  const { planned_pickup: planned, picked_up_at: pickedUp } = details;
  const pickup =
    planned && !pickedUp && load.status === "assigned"
      ? t("load.pickup", { when: when(planned) })
      : null;

  // A delay or a problem whose cause has changed is reported again.
  const again = reasonsFor(config, load.status) && !over;
  const update = load.status === "delayed" ? "load.updateDelay" : "load.updateProblem";

  return (
    <Page
      title={load.ref}
      foot={
        main && (
          <Button
            look="main"
            label={label("move", main.move)}
            onPress={() => start(load, main.to)}
          />
        )
      }
    >
      <RoadSign
        alone
        town={townOf(load)}
        pickup={pickup}
        due={due.words}
        late={due.late}
      />
      <View style={styles.standing}>
        <Status code={load.status} label={label("status", load.status)} />
        {load.statusReason && (
          <AppText style={styles.bold}>{label("reason", load.statusReason)}</AppText>
        )}
        <Priority code={load.priority} label={label} />
        {begun && <DeliveryBegun />}
        {load.pending && <ToSend />}
      </View>
      {offer && (
        <SmsOfferCard
          {...{ work, offer, label }}
          when={when(new Date(offer.move.recordedAt.getTime() + clockOffset))}
        />
      )}
      {!over && way.length > 0 && (
        <Button
          icon={Navigation}
          label={t("load.directions")}
          onPress={() => phone.open(way)}
        />
      )}
      <People {...details} />
      <Goods {...details}>
        {pickedUp && <AppText>{t("load.pickedUp", { when: when(pickedUp) })}</AppText>}
        {load.deliveredAt && (
          <AppText>{t("load.delivered", { when: when(load.deliveredAt) })}</AppText>
        )}
        {/* To copy: hold a finger on it. */}
        <AppText variant="secondary" color="mute" selectable>
          {load.trackingNumber}
        </AppText>
      </Goods>
      <FromOffice {...props} />
      <Pair>
        {again && <Button label={t(update)} onPress={() => start(load, load.status)} />}
        {others.map(({ to, move }) => (
          <Button key={to} label={label("move", move)} onPress={() => start(load, to)} />
        ))}
      </Pair>
      <Button
        icon={MessageSquare}
        label={t("messages.write")}
        onPress={() =>
          router.navigate({ pathname: "/loads/[id]/messages", params: { id: load.id } })
        }
      />
      <CallOffice number={officePhone} />
    </Page>
  );
}

/**
 * Whom the driver is going to, then who booked it. The large button calls the
 * receiver, or the customer when no receiver has a number.
 */
function People(details: Details) {
  const { t } = useTranslation();
  const { dial } = usePhone();
  const { consignee_name = "", consignee_phone: receiver = "" } = details;
  const { customer_name = "", customer_phone: customer = "" } = details;
  // On its own it is on the sign already.
  const address = (details.destination_city && details.destination_address) || "";
  const named = consignee_name !== "" || receiver !== "";
  return (
    <Card>
      {(named || address !== "") && (
        <View>
          {named && <Person {...{ is: t("load.receiver"), name: consignee_name }} />}
          {address !== "" && <AppText selectable>{address}</AppText>}
          {receiver !== "" && <Number of={receiver} />}
        </View>
      )}
      {receiver !== "" && (
        <Button
          icon={Phone}
          label={t("load.callReceiver")}
          onPress={() => dial(receiver)}
        />
      )}
      {(customer_name !== "" || customer !== "") && (
        <Second ruled={named || address !== ""}>
          <View style={styles.person}>
            <Person {...{ is: t("load.customer"), name: customer_name }} />
            {customer !== "" && <Number of={customer} />}
          </View>
          {customer !== "" && receiver !== "" && (
            <Button
              label={t("load.call")}
              spoken={t("load.callCustomer")}
              onPress={() => dial(customer)}
            />
          )}
        </Second>
      )}
      {customer !== "" && receiver === "" && (
        <Button
          icon={Phone}
          label={t("load.callCustomer")}
          onPress={() => dial(customer)}
        />
      )}
    </Card>
  );
}

function Person({ is, name }: { is: string; name: string }) {
  return (
    <View>
      <AppText variant="secondary" color="mute">
        {is}
      </AppText>
      {name !== "" && <AppText style={styles.name}>{name}</AppText>}
    </View>
  );
}

const Number = ({ of }: { of: string }) => <AppText selectable>{of}</AppText>;

function Second({ ruled, children }: { ruled: boolean; children: React.ReactNode }) {
  const colors = useTheme();
  const rule = { borderTopColor: colors.rule };
  return <View style={[styles.second, ruled && [styles.ruled, rule]]}>{children}</View>;
}

/** What the load is, and what the office wants done with it. */
function Goods({ children, ...details }: Details & { children: React.ReactNode }) {
  const { t } = useTranslation();
  const colors = useTheme();
  const { cargo = "", pieces, vehicle = "", instructions = "" } = details;
  const weight = weightOf(details.weight_kg);
  const amount = [pieces, weight && t(`load.${weight.unit}`, { n: weight.n })];
  const words = amount.filter(Boolean).join(", ");
  return (
    <Card>
      {(cargo !== "" || words !== "") && (
        <View>
          {cargo !== "" && <AppText style={styles.name}>{cargo}</AppText>}
          {words !== "" && <AppText>{words}</AppText>}
        </View>
      )}
      {instructions !== "" && (
        <View style={[styles.told, { backgroundColor: colors["late-soft"] }]}>
          <AppText style={styles.bold}>{t("load.instructions")}</AppText>
          <AppText>{instructions}</AppText>
        </View>
      )}
      {vehicle !== "" && (
        <View style={styles.standing}>
          <AppText color="mute">{t("load.vehicle")}</AppText>
          <Plate number={vehicle} />
        </View>
      )}
      <View>{children}</View>
    </Card>
  );
}

/** The last thing the office wrote about it; all of it is on its own screen. */
function FromOffice({ work, load, now }: OfLoad) {
  const { t } = useTranslation();
  const theirs = useLive((db) => conversationOf(db, work.driverId, load.id)).filter(
    (message) => message.from !== null,
  );
  const last = theirs.at(-1);
  if (!last) return null;
  const n = String(theirs.length);
  return (
    <Card>
      <View>
        <AppText variant="heading">
          {theirs.length > 1 ? t("messages.many", { n }) : t("home.fromOffice")}
        </AppText>
        <AppText variant="secondary" color="mute">
          {t("messages.from", { from: last.from, when: whenWords(t, last.at, now) })}
        </AppText>
        <AppText>{messageWords(t, last)}</AppText>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  standing: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: size.gap + size.grid,
  },
  bold: { fontWeight: "600" },
  name: { fontSize: 21, lineHeight: 30, fontWeight: "600" },
  person: { flexGrow: 1, flexShrink: 1, flexBasis: 160 },
  second: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: size.gap + size.grid,
  },
  ruled: { borderTopWidth: 1.5, paddingTop: 14 },
  told: { borderRadius: 8, padding: 12 },
});
