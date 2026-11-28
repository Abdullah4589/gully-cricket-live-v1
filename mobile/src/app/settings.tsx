import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Tap } from "../components/Tap";
import { readDefaults, readSyncSnapshot, writeDefaults } from "../db/database";
import type { MatchDefaults } from "../db/database";
import { kickFlush } from "../sync/kick";
import { hit, solarWindowMinutes, useResponsive, useTheme } from "../theme";
import type { ThemeMode } from "../theme";

const THEME_OPTIONS: { mode: ThemeMode; label: string }[] = [
  { mode: "device", label: "Device" },
  { mode: "light", label: "Light" },
  { mode: "dark", label: "Dark" },
  { mode: "sun", label: "Sunset–Sunrise" },
];

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const { colors, mode, resolved, setMode } = useTheme();
  const { isDesktop, maxWidth } = useResponsive();
  const sync = useQuery({ queryKey: ["sync-status"], queryFn: readSyncSnapshot });
  const [overs, setOvers] = useState("5");
  const [wideRuns, setWideRuns] = useState("1");
  const [noBallRuns, setNoBallRuns] = useState("1");
  const [lastMan, setLastMan] = useState(true);
  const [note, setNote] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    readDefaults()
      .then((defaults) => {
        if (cancelled) {
          return;
        }
        setOvers(String(defaults.overs));
        setWideRuns(String(defaults.wideRuns));
        setNoBallRuns(String(defaults.noBallRuns));
        setLastMan(defaults.lastManStands);
      })
      .catch(() => setNote("Defaults could not be read."));
    return () => {
      cancelled = true;
    };
  }, []);

  async function save() {
    const next: MatchDefaults = {
      overs: Number(overs),
      wideRuns: Number(wideRuns),
      noBallRuns: Number(noBallRuns),
      lastManStands: lastMan,
    };
    if (!Number.isInteger(next.overs) || next.overs < 1 || !Number.isInteger(next.wideRuns) || next.wideRuns < 1 || !Number.isInteger(next.noBallRuns) || next.noBallRuns < 1) {
      setNote("Use whole numbers above zero.");
      return;
    }
    await writeDefaults(next);
    setNote("Defaults saved. New matches will start from these.");
  }

  async function syncNow() {
    setSyncing(true);
    setNote(null);
    try {
      await kickFlush(true);
      await sync.refetch();
    } catch {
      setNote("Sync did not finish.");
    } finally {
      setSyncing(false);
    }
  }

  const pending = sync.data?.pending ?? 0;
  const lastSuccess = sync.data?.lastSuccessAt ? new Date(sync.data.lastSuccessAt).toLocaleString() : "Never";
  const lastError = sync.data?.lastError ?? "None";
  const sunWindow = solarWindowMinutes(new Date());

  return (
    <ScrollView contentContainerStyle={[styles.page, { paddingBottom: insets.bottom + 28, alignItems: isDesktop ? "center" : "stretch" }]}>
      <View style={[styles.container, isDesktop && { maxWidth: Math.min(720, maxWidth), width: "100%" }]}>
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
          <Text style={[styles.section, { color: colors.cream }]}>Appearance</Text>
          <Text style={[styles.help, { color: colors.muted }]}>
            Active: {resolved} {mode === "sun" ? `(sunrise ${fmtMin(sunWindow.sunrise)} · sunset ${fmtMin(sunWindow.sunset)})` : ""}
          </Text>
          <View style={styles.themeGrid}>
            {THEME_OPTIONS.map((opt) => (
              <Tap
                key={opt.mode}
                label={opt.label}
                testID={`theme-${opt.mode}`}
                tone={mode === opt.mode ? "amber" : "ghost"}
                selected={mode === opt.mode}
                onPress={() => void setMode(opt.mode)}
              />
            ))}
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
          <Text style={[styles.section, { color: colors.cream }]}>Default rules</Text>
          <Text style={[styles.help, { color: colors.muted }]}>These prefill a new match.</Text>
          <Labeled label="Overs" value={overs} onChangeText={setOvers} />
          <Labeled label="Wide runs" value={wideRuns} onChangeText={setWideRuns} />
          <Labeled label="No-ball runs" value={noBallRuns} onChangeText={setNoBallRuns} />
          <Tap label={lastMan ? "Last man stands: on" : "Last man stands: off"} tone={lastMan ? "amber" : "ghost"} onPress={() => setLastMan((value) => !value)} />
          <Tap label="Save defaults" tone="amber" onPress={() => void save()} />
        </View>

        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
          <Text style={[styles.section, { color: colors.cream }]}>Sync</Text>
          {sync.isPending ? <Text style={[styles.help, { color: colors.muted }]}>Checking the outbox…</Text> : null}
          {sync.isError ? <Text style={[styles.error, { color: colors.clay }]}>Sync status could not be read.</Text> : null}
          <Text style={[styles.line, { color: colors.cream }]} testID="pending-count">
            Pending: {pending}
          </Text>
          <Text style={[styles.line, { color: colors.cream }]}>Last success: {lastSuccess}</Text>
          <Text style={[styles.line, { color: colors.cream }]}>Last error: {lastError}</Text>
          <Tap label={syncing ? "Syncing…" : "Sync now"} testID="sync-now" tone="amber" disabled={syncing} onPress={() => void syncNow()} />
          {note ? <Text style={[styles.help, { color: colors.muted }]}>{note}</Text> : null}
        </View>

        <Text style={[styles.footer, { color: colors.muted }]}>Built by Abdullah · Karachi</Text>
      </View>
    </ScrollView>
  );
}

function fmtMin(totalMinutes: number): string {
  const clamped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function Labeled({ label, value, onChangeText }: { label: string; value: string; onChangeText: (value: string) => void }) {
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <Text style={[styles.help, { color: colors.muted }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        keyboardType="number-pad"
        style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.cream, borderColor: colors.line }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16 },
  container: { gap: 14 },
  card: { padding: 16, borderRadius: 12, borderWidth: 1, gap: 10 },
  themeGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  section: { fontSize: 18, fontWeight: "800" },
  help: { fontSize: 14 },
  line: { fontSize: 16 },
  error: { fontSize: 15 },
  field: { gap: 6 },
  input: {
    minHeight: hit,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 16,
  },
  footer: {
    textAlign: "center",
    marginTop: 12,
    fontSize: 13,
  },
});
