import { freeSpace, openPhone } from "@/platform/phone";
import { Start } from "@/ui/Start";

export default function RootLayout() {
  return <Start open={openPhone} freeSpace={freeSpace} />;
}
