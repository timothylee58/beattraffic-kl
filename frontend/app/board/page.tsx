import { StationBoard } from "@/components/station-board";
import { pilotStation } from "@/lib/pilot-stations";

export const metadata = { title: "Station board · BeatTraffic KL" };

export default async function Page({ searchParams }: { searchParams: Promise<{ station?: string }> }) {
  return <StationBoard station={pilotStation((await searchParams).station) ?? "klcc"} />;
}
