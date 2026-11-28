import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Tap } from "../components/Tap";
import { createAndStart, readDefaults } from "../db/database";
import { MAX_PLAYERS_PER_TEAM, battingTeamId, createMatch, maxOversPerBowler } from "../engine";
import type { InningsStart, Player, Setup, TossDecision } from "../engine";
import { newId } from "../ids";
import { kickFlush } from "../sync/kick";
import { hit, useResponsive, useTheme } from "../theme";

export default function NewMatchScreen() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { isDesktop, maxWidth } = useResponsive();
  const [teamAId] = useState(newId);
  const [teamBId] = useState(newId);
  const [teamA, setTeamA] = useState("");
  const [teamB, setTeamB] = useState("");
  const [playersA, setPlayersA] = useState<Player[]>([]);
  const [playersB, setPlayersB] = useState<Player[]>([]);
  const [captainA, setCaptainA] = useState<string | null>(null);
  const [keeperA, setKeeperA] = useState<string | null>(null);
  const [captainB, setCaptainB] = useState<string | null>(null);
  const [keeperB, setKeeperB] = useState<string | null>(null);
  const [draftA, setDraftA] = useState("");
  const [draftB, setDraftB] = useState("");
  const [overs, setOvers] = useState("5");
  const [wideRuns, setWideRuns] = useState("1");
  const [noBallRuns, setNoBallRuns] = useState("1");
  const [lastMan, setLastMan] = useState(true);
  const [tossWinner, setTossWinner] = useState(teamAId);
  const [decision, setDecision] = useState<TossDecision>("bat");
  const [strikerId, setStrikerId] = useState<string | null>(null);
  const [nonStrikerId, setNonStrikerId] = useState<string | null>(null);
  const [bowlerId, setBowlerId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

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
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const battingId = useMemo(() => {
    if (!tossWinner) {
      return null;
    }
    try {
      const doc = createMatch(
        draftSetup(teamAId, teamBId, teamA, teamB, playersA, playersB, captainA, keeperA, captainB, keeperB, 1, 1, 1, lastMan, tossWinner, decision),
      );
      return battingTeamId(doc, 1);
    } catch {
      return null;
    }
  }, [captainA, captainB, decision, keeperA, keeperB, lastMan, playersA, playersB, teamA, teamAId, teamB, teamBId, tossWinner]);

  const batters = battingId === teamBId ? playersB : playersA;
  const bowlers = battingId === teamBId ? playersA : playersB;
  const striker = batters.some((player) => player.id === strikerId) ? strikerId : (batters[0]?.id ?? null);
  const nonStriker = batters.some((player) => player.id === nonStrikerId && player.id !== striker)
    ? nonStrikerId
    : (batters.find((player) => player.id !== striker)?.id ?? null);
  const bowler = bowlers.some((player) => player.id === bowlerId) ? bowlerId : (bowlers[0]?.id ?? null);

  const parsedOvers = Number(overs);
  const bowlerCap = Number.isInteger(parsedOvers) && parsedOvers >= 1 ? maxOversPerBowler(parsedOvers) : null;

  function addPlayer(side: "a" | "b") {
    const name = (side === "a" ? draftA : draftB).trim();
    if (name.length === 0) {
      return;
    }
    const list = side === "a" ? playersA : playersB;
    if (list.length >= MAX_PLAYERS_PER_TEAM) {
      setError(`A team can have at most ${MAX_PLAYERS_PER_TEAM} players.`);
      return;
    }
    setError(null);
    const player = { id: newId(), name };
    if (side === "a") {
      setPlayersA((current) => [...current, player]);
      setDraftA("");
    } else {
      setPlayersB((current) => [...current, player]);
      setDraftB("");
    }
  }

  async function start() {
    const oversNum = Number(overs);
    const wideNum = Number(wideRuns);
    const noBallNum = Number(noBallRuns);
    if (teamA.trim().length === 0 || teamB.trim().length === 0) {
      setError("Each side needs a name.");
      return;
    }
    if (playersA.length < 2 || playersB.length < 2) {
      setError("Add at least two players to each side.");
      return;
    }
    if (playersA.length > MAX_PLAYERS_PER_TEAM || playersB.length > MAX_PLAYERS_PER_TEAM) {
      setError(`Each team can have at most ${MAX_PLAYERS_PER_TEAM} players.`);
      return;
    }
    if (!captainA || !keeperA || !captainB || !keeperB) {
      setError("Select one captain and one wicket-keeper for each team.");
      return;
    }
    if (!Number.isInteger(oversNum) || oversNum < 1 || !Number.isInteger(wideNum) || wideNum < 1 || !Number.isInteger(noBallNum) || noBallNum < 1) {
      setError("Overs, wides, and no-balls have to be whole numbers above zero.");
      return;
    }
    if (!tossWinner || !striker || !nonStriker || striker === nonStriker || !bowler || !battingId) {
      setError("Pick the toss, then the two openers and the opening bowler.");
      return;
    }
    const bowlingId = battingId === teamAId ? teamBId : teamAId;
    const setup: Setup = draftSetup(
      teamAId,
      teamBId,
      teamA.trim(),
      teamB.trim(),
      playersA,
      playersB,
      captainA,
      keeperA,
      captainB,
      keeperB,
      oversNum,
      wideNum,
      noBallNum,
      lastMan,
      tossWinner,
      decision,
    );
    const startBody: InningsStart = {
      innings_number: 1,
      batting_team_id: battingId,
      bowling_team_id: bowlingId,
      striker_id: striker,
      non_striker_id: nonStriker,
      opening_bowler_id: bowler,
    };
    setSaving(true);
    setError(null);
    try {
      const localId = await createAndStart(setup, startBody);
      void kickFlush(false);
      router.replace(`/match/${localId}`);
    } catch {
      setError("That match could not be started.");
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView
        contentContainerStyle={[styles.page, { paddingBottom: insets.bottom + 28, alignItems: isDesktop ? "center" : "stretch" }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.container, isDesktop && { maxWidth: Math.min(760, maxWidth), width: "100%" }]}>
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
            <Text style={[styles.section, { color: colors.cream }]}>Squads (max {MAX_PLAYERS_PER_TEAM} players each)</Text>
            <Field label={`Team A (${playersA.length}/${MAX_PLAYERS_PER_TEAM})`} testID="team-a-name" value={teamA} onChangeText={setTeamA} placeholder="North End" />
            <PlayerAdd
              inputId="player-a-input"
              addId="player-a-add"
              value={draftA}
              onChangeText={setDraftA}
              onAdd={() => addPlayer("a")}
              players={playersA}
              captainId={captainA}
              keeperId={keeperA}
              onPickCaptain={setCaptainA}
              onPickKeeper={setKeeperA}
            />
            <Field label={`Team B (${playersB.length}/${MAX_PLAYERS_PER_TEAM})`} testID="team-b-name" value={teamB} onChangeText={setTeamB} placeholder="South End" />
            <PlayerAdd
              inputId="player-b-input"
              addId="player-b-add"
              value={draftB}
              onChangeText={setDraftB}
              onAdd={() => addPlayer("b")}
              players={playersB}
              captainId={captainB}
              keeperId={keeperB}
              onPickCaptain={setCaptainB}
              onPickKeeper={setKeeperB}
            />
          </View>

          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
            <Text style={[styles.section, { color: colors.cream }]}>Format & Rules</Text>
            <View style={styles.row}>
              <Field label="Overs" testID="overs" value={overs} onChangeText={setOvers} keyboard="number-pad" />
              <Field label="Wide" testID="wide-runs" value={wideRuns} onChangeText={setWideRuns} keyboard="number-pad" />
              <Field label="No-ball" testID="noball-runs" value={noBallRuns} onChangeText={setNoBallRuns} keyboard="number-pad" />
            </View>
            {bowlerCap !== null ? (
              <Text style={[styles.hint, { color: colors.amber }]}>
                Bowler quota: max {bowlerCap} {bowlerCap === 1 ? "over" : "overs"} per bowler (≤5 ov: 1 · 10 ov: 2 · 50 ov: 10)
              </Text>
            ) : null}
            <Tap
              label={lastMan ? "Last man stands: on" : "Last man stands: off"}
              testID="last-man"
              tone={lastMan ? "amber" : "ghost"}
              onPress={() => setLastMan((value) => !value)}
            />
          </View>

          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
            <Text style={[styles.section, { color: colors.cream }]}>Toss & Openers</Text>
            <View style={styles.row}>
              <Tap label={teamA.trim() || "Team A"} tone="cream" selected={tossWinner === teamAId} onPress={() => setTossWinner(teamAId)} />
              <Tap label={teamB.trim() || "Team B"} tone="cream" selected={tossWinner === teamBId} onPress={() => setTossWinner(teamBId)} />
            </View>
            <View style={styles.row}>
              <Tap label="Bat" tone="amber" selected={decision === "bat"} onPress={() => setDecision("bat")} />
              <Tap label="Bowl" tone="amber" selected={decision === "bowl"} onPress={() => setDecision("bowl")} />
            </View>
            <Text style={[styles.hint, { color: colors.muted }]}>Striker</Text>
            <ChipRow players={batters} selected={striker} onPick={setStrikerId} />
            <Text style={[styles.hint, { color: colors.muted }]}>Non-striker</Text>
            <ChipRow players={batters.filter((player) => player.id !== striker)} selected={nonStriker} onPick={setNonStrikerId} />
            <Text style={[styles.hint, { color: colors.muted }]}>Opening bowler</Text>
            <ChipRow players={bowlers} selected={bowler} onPick={setBowlerId} />
          </View>

          {error ? <Text style={[styles.error, { color: colors.clay }]}>{error}</Text> : null}
          <Tap label={saving ? "Starting…" : "Start match"} testID="start-match" tone="amber" disabled={saving} onPress={() => void start()} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function draftSetup(
  teamAId: string,
  teamBId: string,
  teamA: string,
  teamB: string,
  playersA: Player[],
  playersB: Player[],
  captainA: string | null,
  keeperA: string | null,
  captainB: string | null,
  keeperB: string | null,
  overs: number,
  wideRuns: number,
  noBallRuns: number,
  lastMan: boolean,
  tossWinner: string,
  decision: TossDecision,
): Setup {
  return {
    overs,
    rules: { wide_runs: wideRuns, no_ball_runs: noBallRuns, last_man_stands: lastMan },
    teams: [
      {
        id: teamAId,
        name: teamA || "Team A",
        players: playersA,
        ...(captainA ? { captain_id: captainA } : {}),
        ...(keeperA ? { wicket_keeper_id: keeperA } : {}),
      },
      {
        id: teamBId,
        name: teamB || "Team B",
        players: playersB,
        ...(captainB ? { captain_id: captainB } : {}),
        ...(keeperB ? { wicket_keeper_id: keeperB } : {}),
      },
    ],
    toss_winner_team_id: tossWinner,
    toss_decision: decision,
  };
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  testID,
  keyboard = "default",
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  testID?: string;
  keyboard?: "default" | "number-pad";
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <Text style={[styles.hint, { color: colors.muted }]}>{label}</Text>
      <TextInput
        testID={testID}
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        keyboardType={keyboard}
        style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.cream, borderColor: colors.line }]}
      />
    </View>
  );
}

function PlayerAdd({
  inputId,
  addId,
  value,
  onChangeText,
  onAdd,
  players,
  captainId,
  keeperId,
  onPickCaptain,
  onPickKeeper,
}: {
  inputId: string;
  addId: string;
  value: string;
  onChangeText: (value: string) => void;
  onAdd: () => void;
  players: Player[];
  captainId: string | null;
  keeperId: string | null;
  onPickCaptain: (id: string) => void;
  onPickKeeper: (id: string) => void;
}) {
  const { colors } = useTheme();
  const full = players.length >= MAX_PLAYERS_PER_TEAM;
  return (
    <View style={styles.players}>
      <View style={styles.row}>
        <TextInput
          testID={inputId}
          accessibilityLabel="Player name"
          value={value}
          onChangeText={onChangeText}
          placeholder={full ? "Squad full (11/11)" : "Player name"}
          placeholderTextColor={colors.muted}
          editable={!full}
          style={[styles.input, styles.playerInput, { backgroundColor: colors.surfaceAlt, color: colors.cream, borderColor: colors.line }]}
          onSubmitEditing={onAdd}
        />
        <Tap label="Add" testID={addId} tone="amber" disabled={full} onPress={onAdd} />
      </View>
      <Text style={[styles.names, { color: colors.cream }]}>
        {players.length === 0
          ? "Nobody added yet."
          : players
              .map((player) => {
                const tags: string[] = [];
                if (player.id === captainId) tags.push("C");
                if (player.id === keeperId) tags.push("WK");
                return tags.length > 0 ? `${player.name} (${tags.join("/")})` : player.name;
              })
              .join(", ")}
      </Text>
      {players.length > 0 ? (
        <View style={styles.roleBlock}>
          <Text style={[styles.hint, { color: colors.muted }]}>Captain (C) — required</Text>
          <ChipRow players={players} selected={captainId} onPick={onPickCaptain} />
          <Text style={[styles.hint, { color: colors.muted }]}>Wicket-Keeper (WK) — required</Text>
          <ChipRow players={players} selected={keeperId} onPick={onPickKeeper} />
        </View>
      ) : null}
    </View>
  );
}

function ChipRow({ players, selected, onPick }: { players: Player[]; selected: string | null; onPick: (id: string) => void }) {
  const { colors } = useTheme();
  if (players.length === 0) {
    return <Text style={[styles.hint, { color: colors.muted }]}>Add players first.</Text>;
  }
  return (
    <View style={[styles.row, styles.wrap]}>
      {players.map((player) => (
        <Tap key={player.id} label={player.name} tone="cream" selected={player.id === selected} onPress={() => onPick(player.id)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { padding: 16 },
  container: { gap: 14 },
  card: { padding: 16, borderRadius: 12, borderWidth: 1, gap: 10 },
  field: { flex: 1, gap: 6 },
  hint: { fontSize: 13, fontWeight: "600" },
  section: { fontSize: 18, fontWeight: "800" },
  input: {
    minHeight: hit,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 16,
  },
  playerInput: { flex: 1 },
  row: { flexDirection: "row", gap: 8 },
  wrap: { flexWrap: "wrap" },
  players: { gap: 8 },
  roleBlock: { gap: 6, marginTop: 2 },
  names: { fontSize: 15 },
  error: { fontSize: 15 },
});
