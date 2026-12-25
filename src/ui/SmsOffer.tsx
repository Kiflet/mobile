import MessageSquare from "lucide-react-native/icons/message-square";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";

import { answerSmsOffer } from "@/actions/sms";
import type { Work } from "@/actions/work";
import type { SmsOffer } from "@/data/sms";
import { OTHER } from "@/domain/moves";
import { smsLink } from "@/domain/sms";
import { usePhone } from "@/state/phone";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { Card } from "./Card";
import { size } from "./theme";
import type { Labels } from "./words";

type Props = { work: Work; offer: SmsOffer; label: Labels };

/** Opens the phone's messages with the move written out; the driver sends it. */
export function SendBySms({ work, offer, label }: Props) {
  const { t } = useTranslation();
  const phone = usePhone();
  const { move, number, command } = offer;
  const { reason, note } = move.payload;
  // "Other" says nothing without the driver's own words.
  const why = reason === OTHER ? note : reason && label("reason", reason);

  function open() {
    phone.open([smsLink(number, [command, why].filter(Boolean).join(" "))]);
    answerSmsOffer(work, move.clientId, "opened");
  }
  const words = move.sms === "opened" ? t("sms.again") : t("sms.send");
  return <Button icon={MessageSquare} label={words} onPress={open} />;
}

/** On a load's screen: what the office hasn't heard, and the way to tell it. */
export function SmsOfferCard({ when, ...props }: Props & { when: string }) {
  const { t } = useTranslation();
  const { work, offer, label } = props;
  const { clientId, payload, sms } = offer.move;
  if (sms === "declined") return null;
  const what = label("status", payload.to);
  return (
    <Card accessibilityLiveRegion="polite">
      <AppText>
        {sms === "opened" ? t("sms.opened", { what }) : t("sms.offer", { what, when })}
      </AppText>
      <View style={styles.answers}>
        <SendBySms {...props} />
        {sms === null && (
          <Button
            look="quiet"
            label={t("sms.notNow")}
            onPress={() => answerSmsOffer(work, clientId, "declined")}
          />
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({ answers: { gap: size.grid } });
