import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { listMatchSummaries } from "../db/database";
import { hit, useResponsive, useTheme } from "../theme";

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { isDesktop, maxWidth } = useResponsive();
  const matches = useQuery({
    queryKey: ["matches"],
    queryFn: listMatchSummaries,
  });

  return (
    <ScrollView contentContainerStyle={[styles.page, { paddingBottom: insets.bottom + 28, alignItems: isDesktop ? "center" : "stretch" }]}>
      <View style={[styles.container, isDesktop && { maxWidth, width: "100%" }]}>
        <View style={styles.topRow}>
          <Pressable testID="new-match" accessibilityRole="button" style={[styles.primary, { backgroundColor: colors.amber }]} onPress={() => router.push("/new")}>
            <Text style={styles.primaryLabel}>+ New match</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={[styles.settings, { backgroundColor: colors.card, borderColor: colors.line }]} onPress={() => router.push("/settings")}>
            <Text style={[styles.settingsLabel, { color: colors.cream }]}>Settings & Theme</Text>
          </Pressable>
        </View>

        {matches.isPending ? <Text style={[styles.muted, { color: colors.muted }]}>Opening the book…</Text> : null}
        {matches.isError ? <Text style={[styles.error, { color: colors.clay }]}>The match list could not be read.</Text> : null}

        {matches.data && matches.data.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.line }]}>
            <Text style={[styles.empty, { color: colors.cream }]}>No matches yet. Start one before the light goes.</Text>
          </View>
        ) : null}

        <View style={[styles.list, isDesktop && styles.listGrid]}>
          {matches.data?.map((match) => (
            <Pressable
              key={match.localId}
              accessibilityRole="button"
              style={[
                styles.card,
                { backgroundColor: colors.card, borderColor: colors.line },
                isDesktop && styles.cardDesktop,
              ]}
              onPress={() => router.push(`/match/${match.localId}`)}
            >
              <Text style={[styles.kicker, { color: colors.muted }]}>MATCH CENTER</Text>
              <Text style={[styles.title, { color: colors.cream }]}>{match.title}</Text>
              <Text style={[styles.score, { color: colors.amber }]}>{match.score}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: {
    padding: 16,
  },
  container: {
    gap: 16,
  },
  topRow: {
    flexDirection: "row",
    gap: 10,
  },
  primary: {
    flex: 1,
    minHeight: hit,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  primaryLabel: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "800",
  },
  muted: {
    fontSize: 15,
  },
  error: {
    fontSize: 15,
  },
  emptyCard: {
    padding: 20,
    borderRadius: 12,
    borderWidth: 1,
  },
  empty: {
    fontSize: 18,
    lineHeight: 26,
    fontWeight: "600",
  },
  list: {
    gap: 10,
  },
  listGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  card: {
    minHeight: hit,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    justifyContent: "center",
    gap: 4,
  },
  cardDesktop: {
    width: "48.8%",
  },
  kicker: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.8,
  },
  title: {
    fontSize: 17,
    fontWeight: "700",
  },
  score: {
    fontSize: 15,
    fontWeight: "700",
  },
  settings: {
    minHeight: hit,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  settingsLabel: {
    fontSize: 15,
    fontWeight: "700",
  },
});
