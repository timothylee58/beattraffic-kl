"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button, ButtonLink } from "@/components/base/buttons/button";
import { pilotStations, type PilotStation } from "@/lib/pilot-stations";
import { cx } from "@/utils/cx";
import { hhmm } from "@/lib/dates";

interface Direction {
  line: string;
  towards: string;
  start: string;
  end: string;
  exact: boolean;
  headwaySeconds: number;
  departures: string[];
}

interface Board {
  asOf: string;
  cached: boolean;
  stations: Record<PilotStation, { valid: boolean; directions: Direction[] }>;
}

function localTime(iso: string, asOf: string) {
  const day = iso.slice(0, 10);
  const today = asOf.slice(0, 10);
  return day === today ? hhmm(iso) : `${day < today ? "yesterday" : "tomorrow"} ${hhmm(iso)}`;
}

export function StationBoard({ station }: { station: PilotStation }) {
  const [data, setData] = useState<Board>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const res = await fetch("/api/transit/board", { cache: "no-store", signal: controller.signal });
        if (!res.ok) throw new Error("Board unavailable");
        const board: Board = await res.json();
        if (!controller.signal.aborted) { setData(board); setFailed(false); }
      } catch {
        if (!controller.signal.aborted) { setData(undefined); setFailed(true); }
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 60_000);
      }
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [attempt]);
  const selected = data?.stations[station];
  return (
    <main className="board-ui mx-auto grid max-w-4xl gap-6 px-4 py-8 text-text-primary">
      <header className="grid justify-items-start gap-2">
        <ButtonLink variant="ghost" href="/">BeatTraffic KL home</ButtonLink>
        <h1 className="text-title-1-medium">Station board</h1>
        <p className="text-body-regular text-text-secondary">Rapid Rail scheduled departures · Kuala Lumpur time</p>
      </header>
      <nav aria-label="Pilot stations" className="flex flex-wrap gap-2">
        {Object.entries(pilotStations).map(([id, label]) => (
          <Link key={id} href={`/board?station=${id}`} scroll={false} aria-current={id === station ? "page" : undefined}
            className={cx("rounded-full border border-border-button-default px-4 py-2 text-body-medium outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring",
              id === station ? "bg-background-tertiary-default text-text-primary" : "bg-background-primary-default text-text-secondary")}>{label}</Link>
        ))}
      </nav>
      <section className="grid gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-title-2-medium">{pilotStations[station]}</h2>
          <ButtonLink href={`/replan?from=${station}`}>Compare routes from here</ButtonLink>
        </div>
        <div aria-live="polite" className="grid gap-3">
          {failed ? <div className="flex flex-wrap items-center gap-3"><p>Timetable unavailable.</p><Button variant="secondary" onClick={() => { setFailed(false); setAttempt(n => n + 1); }}>Retry timetable</Button></div>
            : !data ? <p>Loading scheduled departures…</p>
            : !selected?.valid ? <p>No valid timetable is available for this station.</p>
            : !selected.directions.length ? <p>No upcoming scheduled service in this timetable window.</p>
            : selected.directions.map(d => (
              <article key={d.line + d.towards} className="grid gap-2 border-t border-separator-border py-3 sm:grid-cols-2">
                <div><p className="text-caption-1-semibold text-text-secondary">{d.line}</p>
                  <h3 className="text-headline-medium">Towards {d.towards}</h3></div>
                <div className="sm:text-end">
                  <p className="text-body-medium">{d.exact ? "Scheduled departures" : d.start > data.asOf ? "Next scheduled service" : "Scheduled frequency"}</p>
                  {d.exact ? <p>{d.departures.map(v => localTime(v, data.asOf)).join(" · ")}</p> :
                    <><p className="text-headline-medium">Every {+(d.headwaySeconds / 60).toFixed(1)} min</p>
                      <p className="text-body-2-regular text-text-secondary">{localTime(d.start, data.asOf)} – {localTime(d.end, data.asOf)}</p></>}
                </div>
              </article>
            ))}
        </div>
        <p className="text-body-2-regular text-text-secondary">
          {data?.cached && "Using the saved timetable. "}Times and intervals follow the published schedule. Actual departures can vary.
          {" "}<a className="underline" href="https://developer.data.gov.my/realtime-api/gtfs-static">Prasarana via data.gov.my</a>
          {" · "}<a className="underline" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
        </p>
      </section>
    </main>
  );
}
