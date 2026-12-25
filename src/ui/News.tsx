import Phone from "lucide-react-native/icons/phone";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { dismiss, markSeen } from "@/actions/notices";
import type { Work } from "@/actions/work";
import type { Message } from "@/data/messages";
import type { notices } from "@/data/schema";
import { usePhone } from "@/state/phone";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { Card } from "./Card";
import { Pair } from "./Pair";
import { messageWords, type Labels } from "./words";

/** Opens the dialler; nothing when the office has given no number. */
export function CallOffice({ number }: { number: string }) {
  const { t } = useTranslation();
  const { dial } = usePhone();
  if (!number) return null;
  return <Button icon={Phone} label={t("home.call")} onPress={() => dial(number)} />;
}

type Notice = typeof notices.$inferSelect;

/** Something the driver must know, until they say they do. */
export function NoticeCard(props: { work: Work; notice: Notice; label: Labels }) {
  const { work, notice, label } = props;
  const { t } = useTranslation();
  const ref = notice.shipmentRef ?? "";
  // A delivery the office is checking was not refused.
  const refused = notice.kind === "refusal" && notice.code !== "held_for_review";
  return (
    <Card background={refused ? "bad-soft" : "surface"} accessibilityLiveRegion="polite">
      <View>
        <AppText variant="heading">
          {refused ? t("home.notApplied", { ref }) : ref}
        </AppText>
        <AppText>{label(notice.kind ?? "refusal", notice.code, notice.message)}</AppText>
      </View>
      <Button label={t("home.gotIt")} onPress={() => dismiss(work, notice.id)} />
    </Card>
  );
}

type MessageProps = {
  work: Work;
  message: Message;
  /** Opens the load's messages; null when the load isn't on the phone. */
  onReply: (() => void) | null;
};

/** What the office wrote, until the driver says they have read it. */
export function MessageCard({ work, message, onReply }: MessageProps) {
  const { t } = useTranslation();
  return (
    <Card accessibilityLiveRegion="polite">
      <View>
        <AppText variant="heading">
          {[t("home.fromOffice"), message.trackingNumber?.split("-").at(-1)]
            .filter(Boolean)
            .join(" · ")}
        </AppText>
        <AppText>{messageWords(t, message)}</AppText>
      </View>
      <Pair>
        <Button label={t("home.gotIt")} onPress={() => markSeen(work, message.id)} />
        {onReply && <Button label={t("messages.reply")} onPress={onReply} />}
      </Pair>
    </Card>
  );
}
