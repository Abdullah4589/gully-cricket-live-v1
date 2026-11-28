import { flushMatchQueue } from "./flush";
import type { OutboxRow, SyncRepository } from "./types";
import { isDarkBySun, resolveThemeMode, solarWindowMinutes } from "../theme";

describe("solar theme helpers", () => {
  it("computes a valid sunrise before sunset and resolves day vs night", () => {
    const noon = new Date(2026, 5, 21, 12, 0, 0);
    const midnight = new Date(2026, 5, 21, 0, 30, 0);
    const lon = -(noon.getTimezoneOffset() / 4);
    const win = solarWindowMinutes(noon, 24.86, lon);
    expect(win.sunrise).toBeGreaterThan(200);
    expect(win.sunset).toBeGreaterThan(win.sunrise);
    expect(isDarkBySun(noon, 24.86, lon)).toBe(false);
    expect(isDarkBySun(midnight, 24.86, lon)).toBe(true);
  });

  it("resolves device, light, dark, and sun modes", () => {
    const noon = new Date(2026, 5, 21, 12, 0, 0);
    expect(resolveThemeMode("light", "dark", noon)).toBe("light");
    expect(resolveThemeMode("dark", "light", noon)).toBe("dark");
    expect(resolveThemeMode("device", "light", noon)).toBe("light");
    expect(resolveThemeMode("device", "dark", noon)).toBe("dark");
    expect(resolveThemeMode("sun", "dark", noon)).toBe("light");
  });
});

describe("retried undo header recovery", () => {
  it("acks an undo row when GET /matches/{id} reports X-Voided-Client-Uuids", async () => {
    const uuid = "00000000-0000-4000-8000-0000000000aa";
    const rows: OutboxRow[] = [{ id: 1, localId: "m1", kind: "undo", payload: { client_uuid: uuid } }];
    const acked: number[] = [];
    const repo: SyncRepository = {
      pending: async () => rows,
      ack: async (id) => {
        acked.push(id);
      },
      noteError: async () => undefined,
      noteSuccess: async () => undefined,
      identity: async () => ({ serverId: "srv-1", token: "tok-1" }),
      saveCreated: async () => undefined,
    };

    const fetchImpl = jest
      .fn()
      .mockResolvedValueOnce({
        status: 409,
        ok: false,
        headers: new Headers(),
        text: async () => JSON.stringify({ error: "nothing_to_undo" }),
      } as unknown as Response)
      .mockResolvedValueOnce({
        status: 200,
        ok: true,
        headers: new Headers({ "X-Voided-Client-Uuids": uuid }),
        text: async () => JSON.stringify({ status: "innings_1" }),
      } as unknown as Response);

    const result = await flushMatchQueue(repo, "m1", { baseUrl: "http://api.test", fetchImpl });
    expect(result).toEqual({ acked: 1, error: null });
    expect(acked).toEqual([1]);
  });
});
