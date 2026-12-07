import { beforeEach, describe, expect, it, vi } from "vitest";

// The Blink SDK's table API returns plain arrays / records (not `{ data }`) and takes an id for delete();
// these tests pin the calls to that contract so the old `{ data }` destructuring cannot come back.
const tables = vi.hoisted(() => {
  const make = () => ({ list: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() });
  return { saved_commutes: make(), leaderboard: make(), delay_reports: make(), tickets: make(), stations: make() };
});
vi.mock("@/lib/blink", () => ({ blink: { db: tables, auth: {} } }));

import { fetchActiveReports, fetchReportCounts, submitDelayReport } from "@/lib/delayReports";
import { fetchLeaderboard, recordJourney } from "@/lib/leaderboard";
import { deleteSavedCommute, listSavedCommutes, saveCommute } from "@/lib/savedCommutes";

beforeEach(() => {
  localStorage.clear();
  for (const t of Object.values(tables)) for (const fn of Object.values(t)) fn.mockReset();
});

describe("saved commutes", () => {
  const row = { id: "c1", label: "Work", from_station_id: "a", from_name: "A", to_station_id: "b", to_name: "B", created_at: "2026-01-01" };

  const sdkRow = { id: "c1", label: "Work", fromStationId: "a", fromName: "A", toStationId: "b", toName: "B", createdAt: "2026-01-01" };

  it("lists the rows the SDK returns", async () => {
    tables.saved_commutes.list.mockResolvedValue([sdkRow]);
    await expect(listSavedCommutes("u1")).resolves.toEqual([row]);
    expect(tables.saved_commutes.list).toHaveBeenCalledWith({ where: { user_id: "u1" }, orderBy: { created_at: "desc" } });
  });

  it("returns the created record, not undefined", async () => {
    tables.saved_commutes.create.mockResolvedValue(sdkRow);
    const saved = await saveCommute({ label: "Work", from_station_id: "a", from_name: "A", to_station_id: "b", to_name: "B" }, "u1");
    expect(saved).toEqual(row);
  });

  it("deletes by id string", async () => {
    tables.saved_commutes.delete.mockResolvedValue(undefined);
    await deleteSavedCommute("c1", "u1");
    expect(tables.saved_commutes.delete).toHaveBeenCalledWith("c1");
  });

  it("keeps signed-in failures out of the shared device store", async () => {
    const commute = { label: "Work", from_station_id: "a", from_name: "A", to_station_id: "b", to_name: "B" };
    const guestRow = await saveCommute(commute);
    tables.saved_commutes.create.mockRejectedValue(new Error("offline"));
    tables.saved_commutes.list.mockRejectedValue(new Error("offline"));
    tables.saved_commutes.delete.mockRejectedValue(new Error("offline"));
    await expect(saveCommute(commute, "u1")).rejects.toThrow("offline");
    await expect(listSavedCommutes("u2")).rejects.toThrow("offline");
    await expect(deleteSavedCommute(guestRow.id, "u1")).rejects.toThrow("offline");
    await expect(listSavedCommutes()).resolves.toEqual([guestRow]);
  });
});

describe("leaderboard", () => {
  it("ranks the rows the SDK returns by the chosen metric", async () => {
    tables.leaderboard.list.mockResolvedValue([
      { id: "1", user_id: "a", display_name: "A", distance_km: 5, co2_saved_kg: 1, journey_count: 1, week_start: "w" },
      { id: "2", user_id: "b", display_name: "B", distance_km: 12, co2_saved_kg: 2, journey_count: 3, week_start: "w" },
    ]);
    const entries = await fetchLeaderboard("distance_km");
    expect(entries.map(e => [e.rank, e.user_id])).toEqual([[1, "b"], [2, "a"]]);
  });

  it("updates this week's row when one exists, otherwise creates it", async () => {
    tables.leaderboard.list.mockResolvedValue([{ id: "r1", user_id: "u", distance_km: 10, co2_saved_kg: 1, journey_count: 2 }]);
    await recordJourney("u", "U", 4);
    expect(tables.leaderboard.update).toHaveBeenCalledWith("r1", expect.objectContaining({ distance_km: 14, journey_count: 3 }));
    expect(tables.leaderboard.create).not.toHaveBeenCalled();

    tables.leaderboard.list.mockResolvedValue([]);
    await recordJourney("u", "U", 4);
    expect(tables.leaderboard.create).toHaveBeenCalledTimes(1);
  });
});

describe("delay reports", () => {
  it("writes the report itself (not wrapped in { data })", async () => {
    tables.delay_reports.create.mockResolvedValue({});
    await submitDelayReport("MRT_KAJANG", "minor", "rider-1");
    const arg = tables.delay_reports.create.mock.calls[0]?.[0];
    expect(arg).toMatchObject({ line: "MRT_KAJANG", severity: "minor", user_id: "rider-1" });
    expect(arg).not.toHaveProperty("data");
  });

  it("keeps guest reports on this device without querying the private table", async () => {
    await submitDelayReport("MRT_KAJANG", "minor");
    await expect(fetchReportCounts(false)).resolves.toEqual({ MRT_KAJANG: 1 });
    expect(tables.delay_reports.create).not.toHaveBeenCalled();
    expect(tables.delay_reports.list).not.toHaveBeenCalled();
  });

  it("returns shared SDK timestamps and excludes guest-only reports", async () => {
    const recent = new Date().toISOString();
    await submitDelayReport("MRT_KAJANG", "minor");
    tables.delay_reports.list.mockResolvedValue([
      { id: "db1", line: "MONORAIL", severity: "severe", reportedAt: recent },
      { id: "expired", line: "MONORAIL", severity: "minor", reportedAt: new Date(Date.now() - 31 * 60000).toISOString() },
    ]);
    await expect(fetchActiveReports()).resolves.toEqual([{ id: "db1", line: "MONORAIL", severity: "severe", reported_at: recent }]);
  });

  it("surfaces a failed shared write without counting it locally", async () => {
    tables.delay_reports.create.mockRejectedValue(new Error("offline"));
    await expect(submitDelayReport("MRT_KAJANG", "minor", "u1")).rejects.toThrow("offline");
    await expect(fetchReportCounts(false)).resolves.toEqual({});
  });
});
