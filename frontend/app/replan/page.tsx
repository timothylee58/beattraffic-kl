import { Train } from "lucide-react";
import { Replanner } from "@/components/replanner";

import { pilotStation } from "@/lib/pilot-stations";

export default async function Page({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const from = pilotStation((await searchParams).from);
  return (
    <>
      <header className="border-b">
        <div className="container flex h-14 items-center gap-2">
          <Train className="h-5 w-5 text-primary" aria-hidden />
          <h1 className="text-lg font-semibold">{from ? "Compare routes" : "Disruption re-planner"}</h1>
        </div>
      </header>
      <Replanner key={from} initialOrigin={from} />
    </>
  );
}
