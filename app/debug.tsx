import Constants from "expo-constants";
import { Redirect } from "expo-router";

import { Debug } from "@/ui/Debug";

export default function DebugRoute() {
  return Constants.expoConfig?.extra?.debugScreen ? <Debug /> : <Redirect href="/" />;
}
