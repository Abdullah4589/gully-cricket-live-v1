import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Tap } from "../../../components/Tap";
import { formatEconomy, formatInningsRate, formatStrikeRate, formatToss, legalBalls } from "../../../engine";
import type { InningsView, MatchDocument, Partnership } from "../../../engine";
import { useMatchStore } from "../../../store/match-store";
import { useResponsive, useTheme } from "../../../theme";

export default function ScorecardScreen() {
  const params = useLocalSearchParams<{ id: string | string[] }>();
  const localId = Array.isArray(params.id) ? (params.id[0] ?? "") : (params.id ?? "");
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { isDesktop, maxWidth } = useResponsive();
  const doc = useMatchStore((store) => store.doc);
  const state = useMatchStore((store) => store.state);
  const load = useMatchStore((store) => store.load);
  const [selected, setSelected] = useState<1 | 2 | null>(null);

  useEffect(() => {
    if (localId) {
      void load(localId);
    }
  }, [load, localId]);

  if (!doc || !state) {
    return (
      <View style={styles.center}>
        <Text style={[styles.muted, { color: colors.muted }]}>Opening the scorecard…</Text>
      </View>
    );
  }

  const preferred: 1 | 2 =
    state.innings.some((innings) => innings.innings_number === 2) && (state.status === "innings_2" || state.status === "complete")
      ? 2
      : 1;
  const current = selected ?? preferred;
  const innings = state.innings.find((item) => item.innings_number === current) ?? state.innings[0];
  if (!innings) {
    return (
      <View style={styles.center}>
        <Text style={[styles.muted, { color: colors.muted }]}>No innings yet.</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={[styles.page, { paddingBottom: insets.bottom + 24, alignItems: isDesktop ? "center" : "stretch" }]}>
      <View style={[styles.container, isDesktop && { maxWidth, width: "100%" }]}>
        <Text style={[styles.meta, { color: colors.muted }]} testID="toss-line">
          {formatToss(state)}
        </Text>
        <View style={styles.tabs}>
          {state.innings.map((item) => (
            <Tap
              key={item.innings_number}
              label={`${teamName(doc, item.batting_team_id)} ${item.runs}/${item.wickets}`}
              testID={`innings-tab-${item.innings_number}`}
              tone={item.innings_number === current ? "amber" : "ghost"}
              onPress={() => setSelected(item.innings_number)}
            />
          ))}
        </View>
        <InningsCard doc={doc} innings={innings} isDesktop={isDesktop} />
      </View>
    </ScrollView>
  );
}

function InningsCard({ doc, innings, isDesktop }: { doc: MatchDocument; innings: InningsView; isDesktop: boolean }) {
  const { colors } = useTheme();
  const rate = formatInningsRate(innings.runs, legalBalls(innings.overs));
  return (
    <View style={isDesktop ? styles.desktopGrid : styles.block}>
      <View style={[styles.card, isDesktop && styles.desktopMain, { backgroundColor: colors.card, borderColor: colors.line }]}>
        <Text style={[styles.heading, { color: colors.cream }]}>
          {teamName(doc, innings.batting_team_id)} {innings.runs}/{innings.wickets} ({innings.overs.display})
          {rate ? `  CRR ${rate}` : ""}
        </Text>
        <Text style={[styles.section, { color: colors.amber }]} testID="scorecard-batting">
          Batting
        </Text>
        <View style={[styles.line, styles.headRow, { borderBottomColor: colors.line }]}>
          <View style={styles.who} />
          <Text style={[styles.colHead, { color: colors.muted }]}>R</Text>
          <Text style={[styles.colHead, { color: colors.muted }]}>B</Text>
          <Text style={[styles.colHead, { color: colors.muted }]}>4s</Text>
          <Text style={[styles.colHead, { color: colors.muted }]}>6s</Text>
          <Text style={[styles.colHead, { color: colors.muted }]}>SR</Text>
        </View>
        {innings.batting.map((row) => (
          <View key={row.player_id} style={[styles.line, styles.dataRow, { borderTopColor: colors.line }]} testID={`batter-${row.player_id}`}>
            <View style={styles.who}>
              <Text style={[styles.name, { color: colors.cream }]}>{row.name}</Text>
              <Text style={[styles.meta, { color: row.out ? colors.clay : colors.muted }]}>{row.dismissal}</Text>
            </View>
            <Text style={[styles.col, { color: colors.cream }]}>{row.runs}</Text>
            <Text style={[styles.col, { color: colors.cream }]}>{row.balls}</Text>
            <Text style={[styles.col, { color: colors.cream }]}>{row.fours}</Text>
            <Text style={[styles.col, { color: colors.cream }]}>{row.sixes}</Text>
            <Text style={[styles.col, { color: colors.cream }]}>{formatStrikeRate(row.runs, row.balls)}</Text>
          </View>
        ))}
        <Text style={[styles.section, { color: colors.amber }]}>Bowling</Text>
        <View style={[styles.line, styles.headRow, { borderBottomColor: colors.line }]}>
          <View style={styles.who} />
          <Text style={[styles.colHead, { color: colors.muted }]}>O</Text>
          <Text style={[styles.colHead, { color: colors.muted }]}>M</Text>
          <Text style={[styles.colHead, { color: colors.muted }]}>R</Text>
          <Text style={[styles.colHead, { color: colors.muted }]}>W</Text>
          <Text style={[styles.colHead, { color: colors.muted }]}>Econ</Text>
        </View>
        {innings.bowling.length === 0 ? <Text style={[styles.meta, { color: colors.muted }]}>No balls bowled.</Text> : null}
        {innings.bowling.map((row) => (
          <View key={row.player_id} style={[styles.line, styles.dataRow, { borderTopColor: colors.line }]} testID={`bowler-${row.player_id}`}>
            <View style={styles.who}>
              <Text style={[styles.name, { color: colors.cream }]}>{row.name}</Text>
            </View>
            <Text style={[styles.col, { color: colors.cream }]}>{row.overs.display}</Text>
            <Text style={[styles.col, { color: colors.cream }]}>{row.maidens}</Text>
            <Text style={[styles.col, { color: colors.cream }]}>{row.runs}</Text>
            <Text style={[styles.col, { color: colors.cream }]}>{row.wickets}</Text>
            <Text style={[styles.col, { color: colors.cream }]}>{formatEconomy(row.runs, legalBalls(row.overs))}</Text>
          </View>
        ))}
      </View>

      <View style={[styles.card, isDesktop && styles.desktopRail, { backgroundColor: colors.card, borderColor: colors.line }]}>
        <Text style={[styles.section, { color: colors.amber, marginTop: 0 }]}>Fall of wickets</Text>
        {innings.fall_of_wickets.length === 0 ? <Text style={[styles.meta, { color: colors.muted }]}>None yet.</Text> : null}
        {innings.fall_of_wickets.map((fall) => (
          <Text key={`${fall.wicket}-${fall.batter_id}`} style={[styles.meta, { color: colors.muted }]}>
            {fall.wicket}-{fall.runs} {playerName(doc, fall.batter_id)}
          </Text>
        ))}
        <Text style={[styles.section, { color: colors.amber }]}>Partnerships</Text>
        {innings.partnerships.map((pair) => (
          <Text key={pair.wicket} style={[styles.meta, { color: colors.muted }]} testID={`partnership-${pair.wicket}`}>
            {partnershipText(doc, pair)}
          </Text>
        ))}
        <Text style={[styles.section, { color: colors.amber }]}>Extras</Text>
        <Text style={[styles.meta, { color: colors.muted }]}>
          {innings.extras.total} (wd {innings.extras.wide}, nb {innings.extras.no_ball}, b {innings.extras.bye}, lb {innings.extras.leg_bye})
        </Text>
        <Text style={[styles.section, { color: colors.amber }]}>Over by over</Text>
        {innings.overs_timeline.length === 0 ? <Text style={[styles.meta, { color: colors.muted }]}>No balls yet.</Text> : null}
        {innings.overs_timeline.map((over, index) => (
          <Text key={`over-${index}`} style={[styles.meta, { color: colors.muted }]}>
            {index + 1}: {over.join(" ")}
          </Text>
        ))}
      </View>
    </View>
  );
}

function partnershipText(doc: MatchDocument, pair: Partnership): string {
  const first = `${playerName(doc, pair.batter1_id)} ${pair.batter1_runs} (${pair.batter1_balls})`;
  const second = pair.batter2_id === null ? "" : `, ${playerName(doc, pair.batter2_id)} ${pair.batter2_runs} (${pair.batter2_balls})`;
  return `${pair.wicket}  ${first}${second}  ${pair.runs} (${pair.balls})`;
}

function teamName(doc: MatchDocument, id: string): string {
  return doc.teams.find((team) => team.id === id)?.name ?? id;
}

function playerName(doc: MatchDocument, id: string): string {
  for (const team of doc.teams) {
    const player = team.players.find((item) => item.id === id);
    if (player) {
      return player.name;
    }
  }
  return id;
}

const styles = StyleSheet.create({
  page: { padding: 16 },
  container: { gap: 14 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  tabs: { flexDirection: "row", gap: 8 },
  desktopGrid: { flexDirection: "row", gap: 16, alignItems: "flex-start" },
  desktopMain: { flex: 1.6 },
  desktopRail: { flex: 1 },
  block: { gap: 12 },
  card: { padding: 16, borderRadius: 12, borderWidth: 1, gap: 8 },
  heading: { fontSize: 22, fontWeight: "800" },
  section: { fontSize: 14, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.6, marginTop: 10 },
  line: { flexDirection: "row", justifyContent: "space-between", gap: 12, alignItems: "center" },
  headRow: { paddingBottom: 6, borderBottomWidth: 1 },
  dataRow: { paddingVertical: 6, borderTopWidth: 1 },
  who: { flex: 1 },
  name: { fontSize: 15, fontWeight: "700" },
  meta: { fontSize: 13 },
  col: { width: 44, textAlign: "right", fontSize: 14, fontWeight: "700" },
  colHead: { width: 44, textAlign: "right", fontSize: 12, fontWeight: "700" },
  muted: { fontSize: 15 },
});
