import { useEffect } from "react";

// The database is opened and migrated here, before any screen.
import { phone, startSync } from "@/platform/phone";
import { PhoneProvider } from "@/state/phone";
import { Screens } from "@/ui/Screens";

export default function RootLayout() {
  useEffect(startSync, []);
  return (
    <PhoneProvider phone={phone}>
      <Screens />
    </PhoneProvider>
  );
}
