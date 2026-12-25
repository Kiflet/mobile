import { renderRouter, screen } from "expo-router/testing-library";

import { PhoneProvider } from "@/state/phone";
import { ChoosePin } from "@/ui/ChoosePin";
import { Conversation } from "@/ui/Conversation";
import { ForgotPin } from "@/ui/ForgotPin";
import { Home } from "@/ui/Home";
import { Language } from "@/ui/Language";
import { Load } from "@/ui/Load";
import { Report } from "@/ui/Report";
import { Screens } from "@/ui/Screens";
import { SignIn } from "@/ui/SignIn";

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
      debug: () => null,
    },
    { initialUrl },
  );
  await kit.settle();
  return kit;
}

/** The words of the open screen's title. */
export const title = () => screen.getAllByRole("header")[0]!.props.children;
