import { router, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ScoringKeypad } from "../../../components/ScoringKeypad";
import { Tap } from "../../../components/Tap";
import { activeInnings, batterOptions, battingTeamId, bowlerOptions, formatEconomy, formatResult, formatStrikeRate, legalBalls, maxOversPerBowler, teamPlayers } from "../../../engine";
import type { InningsStart, InningsView, MatchDocument, Player } from "../../../engine";
import type { ScoreAction } from "../../../score";
import { useMatchStore } from "../../../store/match-store";
import { hit, useResponsive, useTheme } from "../../../theme";
import type { Palette } from "../../../theme";

export default function ScoringScreen() {
  const params = useLocalSearchParams<{ id: string | string[] }>();
  const localId = Array.isArray(params.id) ? (params.id[0] ?? "") : (params.id ?? "");
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { isDesktop, maxWidth } = useResponsive();
  const doc = useMatchStore((store) => store.doc);
  const state = useMatchStore((store) => store.state);
  const loading = useMatchStore((store) => store.loading);
  const error = useMatchStore((store) => store.error);
  const load = useMatchStore((store) => store.load);
  const undo = useMatchStore((store) => store.undo);
  const score = useMatchStore((store) => store.score);

  useEffect(() => {
    if (localId) {
      void load(localId);
    }
  }, [localId, load]);

  if (loading || !state || !doc) {
    return (
      <View style={styles.center}>
        <Text style={[styles.muted, { color: colors.muted }]}>{error ?? "Opening the match…"}</Text>
      </View>
    );
  }

  function onScore(action: ScoreAction) {
    if (action.type === "wicket") {
      router.push(`/match/${localId}/wicket`);
      return;
    }
    if (action.type === "undo") {
      void undo();
      return;
    }
    void score(action).catch(() => undefined);
  }

  return (
    <ScrollView contentContainerStyle={[styles.page, { paddingBottom: insets.bottom + 24, alignItems: isDesktop ? "center" : "stretch" }]}>
      <View style={[styles.container, isDesktop && { maxWidth, width: "100%" }]}>
        <View style={styles.nav}>
          <Pressable testID="open-scorecard" accessibilityRole="button" style={[styles.navButton, { backgroundColor: colors.card, borderColor: colors.line }]} onPress={() => router.push(`/match/${localId}/scorecard`)}>
            <Text style={[styles.navLabel, { color: colors.cream }]}>Scorecard</Text>
          </Pressable>
          <Pressable testID="open-share" accessibilityRole="button" style={[styles.navButton, { backgroundColor: colors.card, borderColor: colors.line }]} onPress={() => router.push(`/match/${localId}/share`)}>
            <Text style={[styles.navLabel, { color: colors.cream }]}>Share</Text>
          </Pressable>
        </View>

        <View style={isDesktop ? styles.desktopGrid : styles.mobileStack}>
          <View style={isDesktop ? styles.desktopLeft : undefined}>
            <ScoreBoard />
          </View>
          <View style={isDesktop ? styles.desktopRight : undefined}>
            {state.status === "innings_break" ? <InningsBreak /> : null}
            {state.status === "complete" ? (
              <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
                <Text style={[styles.result, { color: colors.amber }]}>{formatResult(state)}</Text>
                <Text style={[styles.muted, { color: colors.muted }]}>The book is closed.</Text>
              </View>
            ) : null}
            {state.status === "innings_1" || state.status === "innings_2" ? <LiveScoring onScore={onScore} /> : null}
            {error ? <Text style={[styles.error, { color: colors.clay }]}>{error}</Text> : null}
          </View>
        </View>
      </View>
    </ScrollView>
  );
}

function ScoreBoard() {
  const { colors } = useTheme();
  const state = useMatchStore((store) => store.state);
  const doc = useMatchStore((store) => store.doc);
  if (!state || !doc) {
    return null;
  }
  const number = activeInnings(state);
  const live = state.innings.find((innings) => innings.innings_number === number) ?? state.innings[state.innings.length - 1];
  const tokens = live?.overs_timeline[live.overs_timeline.length - 1] ?? [];
  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
      <Text style={[styles.teams, { color: colors.muted }]}>
        {state.teams[0]?.name} vs {state.teams[1]?.name}
      </Text>
      {state.innings.map((innings) => (
        <Text
          key={innings.innings_number}
          style={[
            innings.innings_number === number ? styles.score : styles.otherScore,
            { color: innings.innings_number === number ? colors.cream : colors.muted },
          ]}
          testID={innings.innings_number === (number ?? state.innings.length) ? "score-total" : undefined}
        >
          {teamName(doc, innings.batting_team_id)} {innings.runs}/{innings.wickets}
          <Text style={[styles.overs, { color: colors.amber }]}>  {innings.overs.display}</Text>
        </Text>
      ))}
      {state.status === "innings_2" ? (
        <Text style={[styles.rates, { color: colors.amber }]} testID="live-rates">
          Need {state.runs_needed ?? 0} · CRR {showRate(state.crr)} · RRR {showRate(state.rrr)}
        </Text>
      ) : null}
      {state.status !== "innings_2" && state.crr !== null ? (
        <Text style={[styles.rates, { color: colors.amber }]} testID="live-rates">
          CRR {showRate(state.crr)}
        </Text>
      ) : null}
      <View style={styles.pipRow}>
        {tokens.length === 0 ? (
          <Text style={[styles.muted, { color: colors.muted }]}>This over has not started.</Text>
        ) : (
          tokens.map((token, idx) => (
            <View key={`${token}-${idx}`} style={[styles.pip, pipStyle(token, colors)]}>
              <Text style={[styles.pipText, { color: pipInk(token, colors) }]}>{token}</Text>
            </View>
          ))
        )}
      </View>
      {number && live ? (
        <View style={[styles.crease, { borderTopColor: colors.line }]} testID="crease">
          <Text style={[styles.striker, { color: colors.amber }]}>Striker  {playerName(doc, state.striker_id)}  {batterFigures(live, state.striker_id)}</Text>
          <Text style={[styles.player, { color: colors.cream }]}>
            Non-striker  {state.non_striker_id ? `${playerName(doc, state.non_striker_id)}  ${batterFigures(live, state.non_striker_id)}` : "batting alone"}
          </Text>
          <Text style={[styles.player, { color: colors.cream }]}>Bowler  {bowlerFigures(doc, live, state.bowler_id)}</Text>
          <Text style={[styles.player, { color: colors.cream }]}>Partnership  {partnershipFigures(live)}</Text>
        </View>
      ) : null}
    </View>
  );
}

function pipStyle(token: string, colors: Palette) {
  if (token.endsWith("W")) return { backgroundColor: colors.clay, borderColor: colors.clay };
  if (token === "6" || token.startsWith("nb+6")) return { backgroundColor: colors.six, borderColor: colors.six };
  if (token === "4" || token.startsWith("nb+4")) return { backgroundColor: colors.amber, borderColor: colors.amber };
  if (token.startsWith("wd") || token.startsWith("nb") || token.endsWith("b") || token.endsWith("lb")) {
    return { backgroundColor: colors.surfaceAlt, borderColor: colors.extra };
  }
  return { backgroundColor: colors.surfaceAlt, borderColor: colors.line };
}

function pipInk(token: string, colors: Palette): string {
  if (token.endsWith("W") || token === "6" || token === "4" || token.startsWith("nb+6") || token.startsWith("nb+4")) {
    return "#ffffff";
  }
  if (token.startsWith("wd") || token.startsWith("nb") || token.endsWith("b") || token.endsWith("lb")) {
    return colors.extra;
  }
  return colors.cream;
}

function LiveScoring({ onScore }: { onScore: (action: ScoreAction) => void }) {
  const { colors } = useTheme();
  const doc = useMatchStore((store) => store.doc);
  const state = useMatchStore((store) => store.state);
  const pendingCrease = useMatchStore((store) => store.pendingCrease);
  const pendingBowlerId = useMatchStore((store) => store.pendingBowlerId);
  const setPendingCrease = useMatchStore((store) => store.setPendingCrease);
  const setPendingBowler = useMatchStore((store) => store.setPendingBowler);
  if (!doc || !state) {
    return null;
  }
  const batters = batterOptions(doc);
  const bowlers = bowlerOptions(doc);
  const ready = (!batters.required || pendingCrease !== null) && (!bowlers.required || pendingBowlerId !== null);

  return (
    <View style={styles.block}>
      {batters.required ? (
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
          <Text style={[styles.prompt, { color: colors.cream }]}>{batters.end === "non_striker" ? "New non-striker" : "New striker"}</Text>
          {batters.forced ? (
            <Tap label="Last batter continues" tone="amber" onPress={() => { if (batters.forced) setPendingCrease(batters.forced); }} selected={pendingCrease !== null} />
          ) : (
            batters.options.map((player) => (
              <Tap
                key={player.id}
                label={player.name}
                tone="cream"
                selected={selectedBatter(batters.end, player.id, pendingCrease)}
                onPress={() => {
                  if (batters.end === "non_striker" && state.striker_id) {
                    setPendingCrease({ strikerId: state.striker_id, nonStrikerId: player.id });
                  } else if (state.non_striker_id !== undefined) {
                    setPendingCrease({ strikerId: player.id, nonStrikerId: state.non_striker_id });
                  }
                }}
              />
            ))
          )}
        </View>
      ) : null}
      {bowlers.required ? (
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
          <Text style={[styles.prompt, { color: colors.cream }]}>
            End of the over. New bowler (max {maxOversPerBowler(doc.overs)} {maxOversPerBowler(doc.overs) === 1 ? "over" : "overs"}/bowler).
          </Text>
          {bowlers.options.length === 0 ? (
            <Text style={[styles.muted, { color: colors.clay }]}>No eligible bowlers left under the over limit.</Text>
          ) : (
            bowlers.options.map((player) => (
              <Tap key={player.id} label={player.name} tone="amber" selected={pendingBowlerId === player.id} onPress={() => setPendingBowler(player.id)} />
            ))
          )}
        </View>
      ) : null}
      <ScoringKeypad onScore={onScore} disabled={!ready} />
    </View>
  );
}

function InningsBreak() {
  const doc = useMatchStore((store) => store.doc);
  const state = useMatchStore((store) => store.state);
  const startChase = useMatchStore((store) => store.startChase);
  if (!doc || !state || state.innings[0] === undefined) {
    return null;
  }
  const target = state.innings[0].runs + 1;
  const battingId = battingTeamId(doc, 2);
  const bowlingId = doc.teams.find((team) => team.id !== battingId)?.id ?? "";
  const batters = teamPlayers(doc, battingId);
  const bowlers = teamPlayers(doc, bowlingId);
  return <ChaseForm target={target} batters={batters} bowlers={bowlers} battingId={battingId} bowlingId={bowlingId} onStart={startChase} />;
}

function ChaseForm({
  target,
  batters,
  bowlers,
  battingId,
  bowlingId,
  onStart,
}: {
  target: number;
  batters: Player[];
  bowlers: Player[];
  battingId: string;
  bowlingId: string;
  onStart: (start: InningsStart) => Promise<void>;
}) {
  const { colors } = useTheme();
  const striker = useMatchStore((store) => store.pendingCrease?.strikerId ?? batters[0]?.id ?? null);
  const nonStriker = useMatchStore((store) => store.pendingCrease?.nonStrikerId ?? batters.find((player) => player.id !== striker)?.id ?? null);
  const bowler = useMatchStore((store) => store.pendingBowlerId ?? bowlers[0]?.id ?? null);
  const setPendingCrease = useMatchStore((store) => store.setPendingCrease);
  const setPendingBowler = useMatchStore((store) => store.setPendingBowler);

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
      <Text style={[styles.result, { color: colors.amber }]}>Target {target}</Text>
      <Text style={[styles.prompt, { color: colors.cream }]}>Innings 2 openers</Text>
      <Text style={[styles.muted, { color: colors.muted }]}>Striker</Text>
      {batters.map((player) => (
        <Tap
          key={`s-${player.id}`}
          label={player.name}
          selected={striker === player.id}
          onPress={() => setPendingCrease({ strikerId: player.id, nonStrikerId: nonStriker === player.id ? null : nonStriker })}
        />
      ))}
      <Text style={[styles.muted, { color: colors.muted }]}>Non-striker</Text>
      {batters.filter((player) => player.id !== striker).map((player) => (
        <Tap
          key={`n-${player.id}`}
          label={player.name}
          selected={nonStriker === player.id}
          onPress={() => {
            if (striker) {
              setPendingCrease({ strikerId: striker, nonStrikerId: player.id });
            }
          }}
        />
      ))}
      <Text style={[styles.muted, { color: colors.muted }]}>Opening bowler</Text>
      {bowlers.map((player) => (
        <Tap key={`b-${player.id}`} label={player.name} tone="amber" selected={bowler === player.id} onPress={() => setPendingBowler(player.id)} />
      ))}
      <Tap
        label="Start chase"
        testID="start-chase"
        tone="amber"
        onPress={() => {
          if (!striker || !nonStriker || !bowler || striker === nonStriker) {
            return;
          }
          const start: InningsStart = {
            innings_number: 2,
            batting_team_id: battingId,
            bowling_team_id: bowlingId,
            striker_id: striker,
            non_striker_id: nonStriker,
            opening_bowler_id: bowler,
          };
          void onStart(start).catch(() => undefined);
        }}
      />
    </View>
  );
}

function selectedBatter(end: "striker" | "non_striker" | null, playerId: string, crease: { strikerId: string; nonStrikerId: string | null } | null): boolean {
  if (!crease) {
    return false;
  }
  return end === "non_striker" ? crease.nonStrikerId === playerId : crease.strikerId === playerId;
}

function playerName(doc: MatchDocument, id: string | null): string {
  if (!id) {
    return "—";
  }
  for (const team of doc.teams) {
    const player = team.players.find((item) => item.id === id);
    if (player) {
      return player.name;
    }
  }
  return id;
}

function teamName(doc: MatchDocument, id: string): string {
  return doc.teams.find((team) => team.id === id)?.name ?? id;
}

function showRate(value: number | null): string {
  return value === null ? "—" : String(value);
}

function batterFigures(innings: InningsView, playerId: string | null): string {
  const row = innings.batting.find((item) => item.player_id === playerId);
  const runs = row?.runs ?? 0;
  const balls = row?.balls ?? 0;
  return `${runs} (${balls})  SR ${formatStrikeRate(runs, balls)}`;
}

function bowlerFigures(doc: MatchDocument, innings: InningsView, bowlerId: string | null): string {
  const name = playerName(doc, bowlerId);
  const row = innings.bowling.find((item) => item.player_id === bowlerId);
  if (!row) {
    return `${name}  0.0-0-0-0  Econ -`;
  }
  const figures = `${row.overs.display}-${row.maidens}-${row.runs}-${row.wickets}`;
  return `${name}  ${figures}  Econ ${formatEconomy(row.runs, legalBalls(row.overs))}`;
}

function partnershipFigures(innings: InningsView): string {
  const pair = innings.partnerships[innings.partnerships.length - 1];
  if (!pair) {
    return "0 (0)";
  }
  return `${pair.runs} (${pair.balls})`;
}

const styles = StyleSheet.create({
  page: { padding: 16 },
  container: { gap: 14 },
  desktopGrid: { flexDirection: "row", gap: 16, alignItems: "flex-start" },
  desktopLeft: { flex: 1.2 },
  desktopRight: { flex: 1, gap: 12 },
  mobileStack: { gap: 14 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  nav: { flexDirection: "row", gap: 8 },
  navButton: {
    flex: 1,
    minHeight: hit,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  navLabel: { fontSize: 15, fontWeight: "700" },
  card: { padding: 16, borderRadius: 12, borderWidth: 1, gap: 10 },
  block: { gap: 10 },
  teams: { fontSize: 14, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.6 },
  score: { fontSize: 48, fontWeight: "800", lineHeight: 54 },
  otherScore: { fontSize: 20, fontWeight: "700" },
  overs: { fontSize: 20, fontWeight: "700" },
  rates: { fontSize: 15, fontWeight: "700" },
  pipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 },
  pip: {
    minWidth: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  pipText: { fontSize: 13, fontWeight: "800" },
  crease: { gap: 5, borderTopWidth: 1, paddingTop: 10, marginTop: 4 },
  striker: { fontSize: 16, fontWeight: "800" },
  player: { fontSize: 15 },
  prompt: { fontSize: 17, fontWeight: "800" },
  result: { fontSize: 26, fontWeight: "800" },
  muted: { fontSize: 15 },
  error: { fontSize: 15 },
});
