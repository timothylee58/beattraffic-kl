import type { PlannedRoute } from "@/lib/api";
import { hhmm } from "@/lib/dates";
import { Button } from "@/components/base/buttons/button";

function walking(route: PlannedRoute) {
  return Math.round(route.legs.filter(leg => leg.mode === "walk" || leg.mode === "transfer")
    .reduce((sum, leg) => sum + leg.minutes, 0));
}

function difference(value: number, unit: string, less: string, more: string) {
  if (!value) return null;
  const amount = Math.abs(value);
  return `${amount} ${unit} ${value < 0 ? less : more}`;
}

export function RouteComparison({ routes, selected, onSelect }: {
  routes: PlannedRoute[]; selected: number; onSelect: (index: number) => void;
}) {
  const [first] = routes;
  if (!first) return null;
  return <section aria-label="Route comparison" className="board-ui grid gap-3">
    <h2 className="text-title-2-medium">Compare routes</h2>
    <p className="text-body-regular text-text-secondary">Journey estimates for your arrive-by time. Walking includes interchange time.</p>
    {routes.length === 1 && <p>One route found for this journey.</p>}
    <div className="grid gap-3 md:grid-cols-2">{routes.map((route, index) => {
      const changes = route.transfers - first.transfers;
      const differenceText = [
        difference(Math.round(route.total_minutes) - Math.round(first.total_minutes), "min", "quicker", "longer"),
        changes ? `${Math.abs(changes)} ${changes < 0 ? "fewer" : "more"} change${Math.abs(changes) === 1 ? "" : "s"}` : null,
        difference(walking(route) - walking(first), "min", "less walking", "more walking"),
      ].filter(Boolean).join(", ");
      return <article key={route.rank} className="grid content-start gap-2 rounded-3xl border border-border-button-default bg-background-primary-default p-4 text-text-primary">
        <h3 className="text-headline-medium">Route {route.rank} · {Math.round(route.total_minutes)} min</h3>
        <p>Leave {hhmm(route.depart_by)} · Arrive {hhmm(route.arrive_by)}</p>
        <p>{route.transfers} {route.transfers === 1 ? "change" : "changes"} · {walking(route)} min walking</p>
        {index > 0 && <p className="text-body-2-regular text-text-secondary">{differenceText || "Same duration, changes and walking"} compared with route {first.rank}.</p>}
        <Button variant={selected === index ? "primary" : "secondary"} aria-pressed={selected === index} onClick={() => onSelect(index)}>View route {route.rank}</Button>
      </article>;
    })}</div>
  </section>;
}
