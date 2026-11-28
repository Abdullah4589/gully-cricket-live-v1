import {
  ScoringError,
  appendLegalBall,
  ballEvent,
  createMatch,
  deriveState,
  formatResult,
  peekUndoUuid,
  replayLog,
  startInnings,
  undoLastBall,
} from "../engine";
import type { BallEvent, InningsStart, LegalBallInput, MatchDocument, MatchState, Setup } from "../engine";
import { newId } from "../ids";
import type { CreatedMatch, OutboxRow, SyncRepository } from "../sync/types";

export interface MatchDefaults {
  overs: number;
  wideRuns: number;
  noBallRuns: number;
  lastManStands: boolean;
}

export interface MatchSummary {
  localId: string;
  title: string;
  score: string;
  updatedAt: number;
}

export interface LoadedMatch {
  localId: string;
  doc: MatchDocument;
  state: MatchState;
  publicSlug: string | null;
}

export interface SyncSnapshot {
  pending: number;
  lastSuccessAt: number | null;
  lastError: string | null;
  lastErrorAt: number | null;
}

export type ThemePreference = "device" | "light" | "dark" | "sun";

interface StoredMatch {
  localId: string;
  serverId: string | null;
  publicSlug: string | null;
  scorerToken: string | null;
  setup: Setup;
  innings: InningsStart[];
  balls: { event: BallEvent; voided: boolean }[];
  summaryTitle: string;
  summaryScore: string;
  createdAt: number;
  updatedAt: number;
}

interface StoredOutboxItem {
  id: number;
  localId: string;
  kind: OutboxRow["kind"];
  payload: OutboxRow["payload"];
  status: "pending" | "acked";
  createdAt: number;
}

interface WebStore {
  matches: Record<string, StoredMatch>;
  outbox: StoredOutboxItem[];
  nextOutboxId: number;
  defaults: MatchDefaults;
  themeMode: ThemePreference;
  syncMeta: {
    lastSuccessAt: number | null;
    lastError: string | null;
    lastErrorAt: number | null;
  };
}

const STORAGE_KEY = "gully_cricket_live_web_v1";

const DEFAULTS: MatchDefaults = {
  overs: 5,
  wideRuns: 1,
  noBallRuns: 1,
  lastManStands: true,
};

function emptyStore(): WebStore {
  return {
    matches: {},
    outbox: [],
    nextOutboxId: 1,
    defaults: { ...DEFAULTS },
    themeMode: "device",
    syncMeta: { lastSuccessAt: null, lastError: null, lastErrorAt: null },
  };
}

function readStore(): WebStore {
  if (typeof window === "undefined" || !window.localStorage) {
    return emptyStore();
  }
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return emptyStore();
  }
  try {
    const parsed = JSON.parse(raw) as Partial<WebStore>;
    return {
      matches: parsed.matches ?? {},
      outbox: parsed.outbox ?? [],
      nextOutboxId: parsed.nextOutboxId ?? 1,
      defaults: { ...DEFAULTS, ...(parsed.defaults ?? {}) },
      themeMode: parsed.themeMode ?? "device",
      syncMeta: parsed.syncMeta ?? { lastSuccessAt: null, lastError: null, lastErrorAt: null },
    };
  } catch {
    return emptyStore();
  }
}

function writeStore(store: WebStore): void {
  if (typeof window !== "undefined" && window.localStorage) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  }
}

export async function initDb(): Promise<void> {
  return;
}

export async function listMatchSummaries(): Promise<MatchSummary[]> {
  const store = readStore();
  return Object.values(store.matches)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((m) => ({
      localId: m.localId,
      title: m.summaryTitle,
      score: m.summaryScore,
      updatedAt: m.updatedAt,
    }));
}

export async function listLocalIds(): Promise<string[]> {
  const store = readStore();
  return Object.values(store.matches)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((m) => m.localId);
}

export async function createAndStart(setup: Setup, start: InningsStart): Promise<string> {
  const doc = startInnings(createMatch(setup), start);
  const state = deriveState(doc);
  const localId = newId();
  const now = Date.now();
  const payload = setupPayload(doc);
  const store = readStore();
  store.matches[localId] = {
    localId,
    serverId: null,
    publicSlug: null,
    scorerToken: null,
    setup: payload,
    innings: [start],
    balls: [],
    summaryTitle: summaryTitle(state),
    summaryScore: summaryScore(state),
    createdAt: now,
    updatedAt: now,
  };
  store.outbox.push(
    { id: store.nextOutboxId++, localId, kind: "create_match", payload, status: "pending", createdAt: now },
    { id: store.nextOutboxId++, localId, kind: "start_innings", payload: start, status: "pending", createdAt: now + 1 },
  );
  writeStore(store);
  return localId;
}

export async function loadMatch(localId: string): Promise<LoadedMatch> {
  const store = readStore();
  return hydrate(store, localId);
}

export async function readPublicSlug(localId: string): Promise<string | null> {
  const store = readStore();
  return store.matches[localId]?.publicSlug ?? null;
}

export async function startNextInnings(localId: string, start: InningsStart): Promise<LoadedMatch> {
  const store = readStore();
  const current = hydrate(store, localId);
  const next = startInnings(current.doc, start);
  const state = deriveState(next);
  const now = Date.now();
  const row = store.matches[localId];
  if (!row) {
    throw new Error("not_found");
  }
  row.innings.push(start);
  row.summaryTitle = summaryTitle(state);
  row.summaryScore = summaryScore(state);
  row.updatedAt = now;
  store.outbox.push({
    id: store.nextOutboxId++,
    localId,
    kind: "start_innings",
    payload: start,
    status: "pending",
    createdAt: now,
  });
  writeStore(store);
  return { localId, doc: next, state, publicSlug: row.publicSlug };
}

export async function scoreBall(localId: string, input: LegalBallInput): Promise<LoadedMatch> {
  const store = readStore();
  const current = hydrate(store, localId);
  const next = appendLegalBall(current.doc, input);
  const stored = next.balls[next.balls.length - 1];
  if (!stored) {
    throw new Error("missing_ball");
  }
  const event = ballEvent(stored);
  const state = deriveState(next);
  const now = Date.now();
  const row = store.matches[localId];
  if (!row) {
    throw new Error("not_found");
  }
  row.balls.push({ event, voided: false });
  row.summaryTitle = summaryTitle(state);
  row.summaryScore = summaryScore(state);
  row.updatedAt = now;
  store.outbox.push({
    id: store.nextOutboxId++,
    localId,
    kind: "events",
    payload: event,
    status: "pending",
    createdAt: now,
  });
  writeStore(store);
  return { localId, doc: next, state, publicSlug: row.publicSlug };
}

export async function undoBall(localId: string): Promise<LoadedMatch> {
  const store = readStore();
  const current = hydrate(store, localId);
  const clientUuid = peekUndoUuid(current.doc);
  if (clientUuid === null) {
    throw new ScoringError("nothing_to_undo");
  }
  const next = undoLastBall(current.doc);
  const state = deriveState(next);
  const now = Date.now();
  const row = store.matches[localId];
  if (!row) {
    throw new Error("not_found");
  }
  for (const ball of row.balls) {
    if (ball.event.client_uuid === clientUuid) {
      ball.voided = true;
    }
  }
  row.summaryTitle = summaryTitle(state);
  row.summaryScore = summaryScore(state);
  row.updatedAt = now;
  store.outbox.push({
    id: store.nextOutboxId++,
    localId,
    kind: "undo",
    payload: { client_uuid: clientUuid },
    status: "pending",
    createdAt: now,
  });
  writeStore(store);
  return { localId, doc: next, state, publicSlug: row.publicSlug };
}

export async function readDefaults(): Promise<MatchDefaults> {
  return { ...readStore().defaults };
}

export async function writeDefaults(defaults: MatchDefaults): Promise<void> {
  const store = readStore();
  store.defaults = { ...defaults };
  writeStore(store);
}

export async function readThemePreference(): Promise<ThemePreference> {
  return readStore().themeMode;
}

export async function writeThemePreference(mode: ThemePreference): Promise<void> {
  const store = readStore();
  store.themeMode = mode;
  writeStore(store);
}

export async function readSyncSnapshot(): Promise<SyncSnapshot> {
  const store = readStore();
  const pending = store.outbox.filter((item) => item.status === "pending").length;
  return {
    pending,
    lastSuccessAt: store.syncMeta.lastSuccessAt,
    lastError: store.syncMeta.lastError,
    lastErrorAt: store.syncMeta.lastErrorAt,
  };
}

export function sqliteSyncRepository(): SyncRepository {
  return {
    async pending(localId) {
      const store = readStore();
      return store.outbox
        .filter((item) => item.localId === localId && item.status === "pending")
        .sort((a, b) => a.id - b.id)
        .map((item) => ({ id: item.id, localId: item.localId, kind: item.kind, payload: item.payload }) as OutboxRow);
    },
    async ack(id) {
      const store = readStore();
      const target = store.outbox.find((item) => item.id === id);
      if (target) {
        target.status = "acked";
        writeStore(store);
      }
    },
    async noteError(code) {
      const store = readStore();
      store.syncMeta.lastError = code;
      store.syncMeta.lastErrorAt = Date.now();
      writeStore(store);
    },
    async noteSuccess() {
      const store = readStore();
      store.syncMeta.lastSuccessAt = Date.now();
      store.syncMeta.lastError = null;
      store.syncMeta.lastErrorAt = null;
      writeStore(store);
    },
    async identity(localId) {
      const row = readStore().matches[localId];
      return { serverId: row?.serverId ?? null, token: row?.scorerToken ?? null };
    },
    async saveCreated(localId, created: CreatedMatch) {
      const store = readStore();
      const row = store.matches[localId];
      if (row) {
        row.serverId = created.id;
        row.publicSlug = created.public_slug;
        row.scorerToken = created.scorer_token;
        writeStore(store);
      }
    },
  };
}

function hydrate(store: WebStore, localId: string): LoadedMatch {
  const row = store.matches[localId];
  if (!row) {
    throw new Error("not_found");
  }
  const doc = replayLog(row.setup, row.innings, row.balls);
  return { localId, doc, state: deriveState(doc), publicSlug: row.publicSlug };
}

function setupPayload(doc: MatchDocument): Setup {
  return {
    overs: doc.overs,
    rules: { ...doc.rules },
    teams: doc.teams.map((team) => ({
      id: team.id,
      name: team.name,
      players: team.players.map((player) => ({ id: player.id, name: player.name })),
      ...(team.captain_id ? { captain_id: team.captain_id } : {}),
      ...(team.wicket_keeper_id ? { wicket_keeper_id: team.wicket_keeper_id } : {}),
    })),
    toss_winner_team_id: doc.tossWinnerTeamId,
    toss_decision: doc.tossDecision,
  };
}

function summaryTitle(state: MatchState): string {
  return `${state.teams[0]?.name ?? "Side A"} vs ${state.teams[1]?.name ?? "Side B"}`;
}

function summaryScore(state: MatchState): string {
  if (state.status === "complete") {
    return formatResult(state);
  }
  const live = state.innings[state.innings.length - 1];
  if (!live) {
    return "Not started";
  }
  const name = state.teams.find((team) => team.id === live.batting_team_id)?.name ?? "Batting";
  if (state.status === "innings_break") {
    return `${name} ${live.runs}/${live.wickets} · innings break`;
  }
  return `${name} ${live.runs}/${live.wickets} (${live.overs.display})`;
}
