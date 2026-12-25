import ArrowLeft from "lucide-react-native/icons/arrow-left";
import { useFocusEffect, useRouter } from "expo-router";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import {
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useToasts } from "@/state/toast";

import { AppText } from "./AppText";
import { Icon } from "./Icon";
import { size, useTheme } from "./theme";

type Props = {
  title: string;
  children: ReactNode;
  /** What the screen is for, always in reach of a thumb. */
  foot?: ReactNode;
  /** Opens at its end, and stays there as more comes. */
  fromEnd?: boolean;
};

// A screen opened from Home: the green bar with the way back, what the screen
// shows, and its main button at the bottom.
export function Page({ title, children, foot, fromEnd = false }: Props) {
  const colors = useTheme();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const toEnd = () => {
    if (fromEnd) scroll.current?.scrollToEnd({ animated: false });
  };
  return (
    <View style={[styles.screen, { backgroundColor: colors.ground }]}>
      <TitleBar title={title} />
      <KeyboardAvoidingView behavior="padding" style={styles.screen}>
        <ScrollView
          ref={scroll}
          onContentSizeChange={toEnd}
          onLayout={toEnd}
          contentContainerStyle={[styles.page, fromEnd && styles.fromEnd]}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
        {foot ? <Foot>{foot}</Foot> : <SafeAreaView edges={["bottom"]} />}
      </KeyboardAvoidingView>
    </View>
  );
}

/** Goes back, or to Home from a screen that a link opened. */
export function useBack() {
  const router = useRouter();
  return () => (router.canGoBack() ? router.back() : router.replace("/"));
}

function TitleBar({ title }: { title: string }) {
  const colors = useTheme();
  const { t } = useTranslation();
  const back = useBack();
  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={{ backgroundColor: colors.bar }}
    >
      <View style={styles.bar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("back")}
          onPress={back}
          style={styles.back}
        >
          <Icon of={ArrowLeft} size={26} color="white" />
        </Pressable>
        <AppText
          variant="heading"
          color="white"
          accessibilityRole="header"
          style={styles.title}
        >
          {title}
        </AppText>
      </View>
    </SafeAreaView>
  );
}

/** Whether the keyboard covers the bottom of the screen, the phone's bar there too. */
function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", () => setOpen(true));
    const hidden = Keyboard.addListener("keyboardDidHide", () => setOpen(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return open;
}

function Foot({ children }: { children: ReactNode }) {
  const colors = useTheme();
  const id = useId();
  const [height, setHeight] = useState(0);
  const typing = useKeyboardOpen();
  // Toasts are said above the open screen's foot. The screen left lets go of
  // its own only: the one opened may have said how tall its foot is already.
  useFocusEffect(
    useCallback(() => {
      useToasts.setState({ foot: { of: id, height } });
      return () =>
        useToasts.setState(({ foot }) => ({ foot: foot?.of === id ? null : foot }));
    }, [id, height]),
  );
  return (
    <SafeAreaView
      testID="foot"
      edges={typing ? ["left", "right"] : ["bottom", "left", "right"]}
      onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}
      style={{ backgroundColor: colors.surface }}
    >
      <View style={[styles.foot, { borderTopColor: colors.rule }]}>{children}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    padding: size.grid,
    paddingRight: 14,
  },
  back: {
    width: size.row,
    height: size.row,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 27, lineHeight: 36, flex: 1 },
  page: { padding: 14, paddingTop: size.padding, paddingBottom: 24, gap: 14 },
  fromEnd: { flexGrow: 1, justifyContent: "flex-end" },
  foot: { padding: 14, paddingTop: 12, gap: size.gap + 2, borderTopWidth: 1.5 },
});
