export const pilotStations = {
  klcc: "KLCC",
  tun_razak_exchange: "Tun Razak Exchange (TRX)",
  putrajaya_sentral: "Putrajaya Sentral",
  subang_jaya: "Subang Jaya",
  pasar_seni: "Pasar Seni",
  kl_sentral: "KL Sentral",
} as const;

export type PilotStation = keyof typeof pilotStations;

export function pilotStation(id: unknown): PilotStation | undefined {
  return typeof id === "string" && Object.hasOwn(pilotStations, id) ? id as PilotStation : undefined;
}
