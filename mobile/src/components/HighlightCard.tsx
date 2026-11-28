import { StyleSheet, Text, View } from "react-native";

import { formatResult, inningsHeadline, topBatter, topBowler } from "../engine";
import type { MatchState } from "../engine";
import { useTheme } from "../theme";

export function HighlightCard({ state, testID }: { state: MatchState; testID?: string }) {
  const { colors } = useTheme();
  const batter = topBatter(state);
  const bowler = topBowler(state);
  const first = inningsHeadline(state, 1);
  const second = inningsHeadline(state, 2);
  const live = state.innings[state.innings.length - 1];
  const liveName = live ? (state.teams.find((team) => team.id === live.batting_team_id)?.name ?? "Batting") : "";

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.amber }]} testID={testID}>
      <Text style={[styles.kicker, { color: colors.amber }]}>GULLY CRICKET LIVE</Text>
      <Text style={[styles.teams, { color: colors.cream }]}>
        {state.teams[0]?.name ?? "Side A"} vs {state.teams[1]?.name ?? "Side B"}
      </Text>
      {second && first ? (
        <View style={styles.scores}>
          <Text style={[styles.score, { color: colors.cream }]}>{first}</Text>
          <Text style={[styles.score, { color: colors.cream }]}>{second}</Text>
        </View>
      ) : (
        <Text style={[styles.hero, { color: colors.cream }]}>
          {live ? `${live.runs}/${live.wickets}` : "0/0"}
          {live ? <Text style={[styles.overs, { color: colors.muted }]}>  {live.overs.display}</Text> : null}
        </Text>
      )}
      {second && first ? null : <Text style={[styles.side, { color: colors.muted }]}>{liveName}</Text>}
      <Text style={[styles.line, { color: colors.cream }]}>{batter ? `${batter.name}  ${batter.runs} (${batter.balls})` : "No batter yet"}</Text>
      <Text style={[styles.line, { color: colors.cream }]}>{bowler ? `${bowler.name}  ${bowler.wickets}/${bowler.runs}` : "No bowler yet"}</Text>
      <Text style={[styles.result, { color: colors.amber }]}>{formatResult(state)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 320,
    borderRadius: 14,
    borderWidth: 1.5,
    padding: 20,
    gap: 8,
  },
  kicker: {
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1,
  },
  teams: {
    fontSize: 18,
    fontWeight: "700",
  },
  scores: {
    gap: 4,
  },
  score: {
    fontSize: 26,
    fontWeight: "800",
  },
  hero: {
    fontSize: 52,
    fontWeight: "800",
  },
  overs: {
    fontSize: 20,
    fontWeight: "600",
  },
  side: {
    fontSize: 15,
  },
  line: {
    fontSize: 15,
  },
  result: {
    fontSize: 18,
    fontWeight: "800",
    marginTop: 6,
  },
});
