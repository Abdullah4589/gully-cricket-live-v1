import { QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { AppState, Text, View } from "react-native";

import { initDb } from "../db/database";
import { queryClient } from "../query";
import { kickFlush } from "../sync/kick";
import { useTheme, useThemeStore } from "../theme";

export default function RootLayout() {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const { colors, mode } = useTheme();
  const hydrateTheme = useThemeStore((store) => store.hydrate);
  const bumpTick = useThemeStore((store) => store.bumpTick);

  useEffect(() => {
    let cancelled = false;
    initDb()
      .then(() => hydrateTheme())
      .then(() => {
        if (!cancelled) {
          setReady(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFailed(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [hydrateTheme]);

  useEffect(() => {
    if (mode !== "sun") {
      return;
    }
    const timer = setInterval(() => bumpTick(), 60_000);
    return () => clearInterval(timer);
  }, [mode, bumpTick]);

  useEffect(() => {
    if (!ready) {
      return;
    }
    void kickFlush(false);
    const appState = AppState.addEventListener("change", (next) => {
      if (next === "active") {
        bumpTick();
        void kickFlush(false);
      }
    });
    return () => appState.remove();
  }, [ready, bumpTick]);

  if (failed) {
    return (
      <View style={[styles.boot, { backgroundColor: colors.background }]}>
        <Text style={[styles.bootText, { color: colors.cream }]}>The match book could not open.</Text>
      </View>
    );
  }
  if (!ready) {
    return <View style={[styles.boot, { backgroundColor: colors.background }]} />;
  }

  return (
    <QueryClientProvider client={queryClient}>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.headerBg },
          headerTintColor: colors.headerInk,
          headerTitleStyle: { color: colors.headerInk, fontWeight: "700" },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="index" options={{ title: "Gully Cricket Live" }} />
        <Stack.Screen name="new" options={{ title: "New match" }} />
        <Stack.Screen name="settings" options={{ title: "Settings" }} />
        <Stack.Screen name="match/[id]" options={{ headerShown: false }} />
      </Stack>
    </QueryClientProvider>
  );
}

const styles = {
  boot: {
    flex: 1,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    padding: 24,
  },
  bootText: {
    fontSize: 18,
  },
};
