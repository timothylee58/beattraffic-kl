import { expect, test } from "@playwright/test";
import { pilotStations } from "../lib/pilot-stations";

test("unavailable timetable retries without presenting departures as live", async ({ page }) => {
  let failed = true;
  await page.route("**/api/transit/board", route => failed
    ? route.fulfill({ status: 503, json: {} })
    : route.fulfill({ json: { asOf: "2026-12-07T10:00:00+08:00", cached: true,
        stations: { klcc: { valid: false, directions: [] } } } }));
  await page.goto("/board");
  await expect(page.getByText("Timetable unavailable.", { exact: true })).toBeVisible();
  failed = false;
  await page.getByRole("button", { name: "Retry timetable" }).click();
  await expect(page.getByText("No valid timetable is available for this station.")).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(0);
});

test("six station boards and a route comparison using the transit API", async ({ page }, info) => {
  test.skip(!process.env.QA_TRANSIT_API, "Run with API_URL pointing to the local orchestration API and QA_TRANSIT_API=1");
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/");
  await page.getByRole("link", { name: "Station board", exact: true }).click();
  const nav = page.getByRole("navigation", { name: "Pilot stations" });
  for (const [id, name] of Object.entries(pilotStations)) {
    await nav.getByRole("link", { name, exact: true }).click();
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: /^Towards / }).first()).toBeVisible();
    await expect(page.getByText(/^(Scheduled frequency|Next scheduled service|Scheduled departures)$/).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Compare routes from here" })).toHaveAttribute("href", "/replan?from=" + id);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await nav.getByRole("link", { name: "Subang Jaya" }).click();
  await expect(page.getByRole("heading", { name: "Subang Jaya", exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("station-board.png") });
  await page.getByRole("link", { name: "Compare routes from here" }).click();
  await expect(page.locator("#origin")).toHaveValue("subang_jaya");
  await page.locator("#dest").selectOption("tun_razak_exchange");
  const response = page.waitForResponse(r => r.url().endsWith("/api/transit/replan"));
  await page.getByRole("button", { name: "Compare routes", exact: true }).click();
  const answer = await (await response).json();
  expect(answer.routes.length).toBeGreaterThan(1);
  const comparison = page.getByRole("region", { name: "Route comparison" });
  await expect(comparison.getByRole("article")).toHaveCount(answer.routes.length);
  await expect(comparison.getByText(/compared with route 1/).first()).toBeVisible();
  await comparison.getByRole("button", { name: "View route 2" }).click();
  await expect(comparison.getByRole("button", { name: "View route 2" })).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await comparison.screenshot({ path: info.outputPath("route-comparison.png") });
  await page.locator("#dest").selectOption("putrajaya_sentral");
  await expect(comparison).toHaveCount(0);
  expect(errors).toEqual([]);
});
