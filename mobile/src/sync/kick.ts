import * as Network from "expo-network";

import { listLocalIds, sqliteSyncRepository } from "../db/database";
import { queryClient } from "../query";
import { apiBase } from "./api";
import { flushMatchQueue } from "./flush";

let activeFlush: Promise<void> | null = null;
let queuedForce: boolean | null = null;

/**
 * Serialize outbox flushes so rapid scoring taps, undos, and foreground
 * events never race on the same match queue.
 */
export function kickFlush(force: boolean): Promise<void> {
  if (activeFlush) {
    queuedForce = queuedForce === null ? force : queuedForce || force;
    return activeFlush;
  }
  activeFlush = runLoop(force).finally(() => {
    activeFlush = null;
  });
  return activeFlush;
}

async function runLoop(initialForce: boolean): Promise<void> {
  let force: boolean | null = initialForce;
  while (force !== null) {
    const currentForce = force;
    force = null;
    await runOnce(currentForce);
    if (queuedForce !== null) {
      force = queuedForce;
      queuedForce = null;
    }
  }
}

async function runOnce(force: boolean): Promise<void> {
  if (!force) {
    const state = await Network.getNetworkStateAsync();
    if (state.isConnected === false || state.isInternetReachable === false) {
      return;
    }
  }
  const repo = sqliteSyncRepository();
  const ids = await listLocalIds();
  for (const localId of ids) {
    await flushMatchQueue(repo, localId, { baseUrl: apiBase() });
  }
  await queryClient.invalidateQueries({ queryKey: ["sync-status"] });
  await queryClient.invalidateQueries({ queryKey: ["matches"] });
}
