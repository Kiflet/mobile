import { renderRouter, screen } from "expo-router/testing-library";

import { PhoneProvider } from "@/state/phone";
import { ChangePin } from "@/ui/ChangePin";
import { ChoosePin } from "@/ui/ChoosePin";
import { Conversation } from "@/ui/Conversation";
import { DeleteAll } from "@/ui/DeleteAll";
import { Deliver } from "@/ui/Deliver";
import { ForgotPin } from "@/ui/ForgotPin";
import { Home } from "@/ui/Home";
import { Language } from "@/ui/Language";
import { Load } from "@/ui/Load";
import { Menu } from "@/ui/Menu";
import { Messages } from "@/ui/Messages";
import { Photo } from "@/ui/Photo";
import { Recording } from "@/ui/Recording";
import { Report } from "@/ui/Report";
import { Saved } from "@/ui/Saved";
import { Screens } from "@/ui/Screens";
import { Sending } from "@/ui/Sending";
import { SignIn } from "@/ui/SignIn";
import { Signature } from "@/ui/Signature";
import { SignOut } from "@/ui/SignOut";
import { SmsCodes } from "@/ui/SmsCodes";
import { Storage } from "@/ui/Storage";
import { Update } from "@/ui/Update";

import type { Phone } from "./phone";
import { forScreens } from "./screens";

/** The app, opened at its start or by a link: `app/`, on a phone in memory. */
export async function openApp<P extends Phone>(inMemory: P, initialUrl = "/") {
  const kit = forScreens(inMemory);
  await renderRouter(
    {
      _layout: () => (
        <PhoneProvider phone={kit.phone}>
          <Screens />
        </PhoneProvider>
      ),
      index: Home,
      language: Language,
      "sign-in": SignIn,
      "forgot-pin": ForgotPin,
      "choose-pin": ChoosePin,
      "loads/[id]/index": Load,
      "loads/[id]/report/[to]": Report,
      "loads/[id]/messages": Conversation,
      "loads/[id]/deliver": Deliver,
      "loads/[id]/photo": Photo,
      "loads/[id]/signature": Signature,
      "loads/[id]/saved": Saved,
      menu: Menu,
      messages: Messages,
      sending: Sending,
      recording: Recording,
      "sms-codes": SmsCodes,
      "change-pin": ChangePin,
      storage: Storage,
      "delete-all": DeleteAll,
      "sign-out": SignOut,
      update: Update,
      debug: () => null,
    },
    { initialUrl },
  );
  await kit.settle();
  return kit;
}

/** The words of the open screen's title. */
export const title = () => screen.getAllByRole("header")[0]!.props.children;
