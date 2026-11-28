import { Stack } from "expo-router";

import { useTheme } from "../../../theme";

export default function MatchLayout() {
  const { colors } = useTheme();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.headerBg },
        headerTintColor: colors.headerInk,
        headerTitleStyle: { color: colors.headerInk, fontWeight: "700" },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="index" options={{ title: "Live Scoring" }} />
      <Stack.Screen name="wicket" options={{ title: "Wicket" }} />
      <Stack.Screen name="scorecard" options={{ title: "Scorecard" }} />
      <Stack.Screen name="share" options={{ title: "Share" }} />
    </Stack>
  );
}
