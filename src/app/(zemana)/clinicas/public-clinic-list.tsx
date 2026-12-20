"use client";

import { useId, useState } from "react";

import { Icon } from "@/app/[slug]/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { matchesClinicSearch } from "@/modules/clients/my-clinics-list";
import {
  formatDistance,
  type Point,
  sortByDistance,
} from "@/modules/geo/distance";

type Entry = {
  slug: string;
  searchText: string;
  location: Point | null;
  card: React.ReactNode;
};

type Nearby =
  { state: "idle" | "loading" | "failed" } | { state: "ready"; here: Point };

// The public clinic list (/clinicas), rendered on the server. A search field
// filters it as she types; "Perto de mim" orders it by distance. Her location
// stays in this browser: the clinics' locations come with the page and the
// distance is worked out here. Without JavaScript the whole list shows.
export function PublicClinicList({
  entries,
  initialQuery = "",
}: {
  entries: Entry[];
  initialQuery?: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [nearby, setNearby] = useState<Nearby>({ state: "idle" });
  const inputId = useId();

  const found = entries.filter((entry) =>
    matchesClinicSearch(entry.searchText, query),
  );
  const visible =
    nearby.state === "ready"
      ? sortByDistance(found, nearby.here)
      : found.map((entry) => ({ ...entry, distance: null }));
  const anyLocation = entries.some((entry) => entry.location);

  function findNearby() {
    if (!("geolocation" in navigator)) {
      setNearby({ state: "failed" });
      return;
    }
    setNearby({ state: "loading" });
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        setNearby({
          state: "ready",
          here: { latitude: coords.latitude, longitude: coords.longitude },
        }),
      () => setNearby({ state: "failed" }),
      { maximumAge: 10 * 60_000, timeout: 15_000 },
    );
  }

  return (
    <>
      <div className="grid gap-2">
        <div className="relative">
          <label htmlFor={inputId} className="sr-only">
            Buscar clínica
          </label>
          <Icon
            name="search"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            id={inputId}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar por nome, área ou endereço"
            autoComplete="off"
            className="pl-9"
          />
        </div>
        {anyLocation ? (
          <Button
            type="button"
            variant="outline"
            disabled={nearby.state === "loading"}
            onClick={findNearby}
          >
            <Icon name="map" />
            {nearby.state === "loading"
              ? "Procurando você..."
              : nearby.state === "ready"
                ? "Mais perto de você primeiro"
                : "Clínicas perto de mim"}
          </Button>
        ) : null}
        {nearby.state === "failed" ? (
          <p role="status" className="text-sm text-muted-foreground">
            Não conseguimos sua localização. Você ainda pode buscar pelo nome ou
            pelo bairro.
          </p>
        ) : null}
      </div>
      {visible.length === 0 ? (
        <p
          role="status"
          className="rounded-2xl border bg-card p-5 text-muted-foreground"
        >
          Nenhuma clínica encontrada para “{query.trim()}”.
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-3">
          {visible.map((entry) => (
            <li key={entry.slug} className="relative min-w-0">
              {entry.card}
              {entry.distance !== null ? (
                <span className="pointer-events-none absolute top-4 left-4 rounded-full bg-background/90 px-2 py-0.5 text-xs font-semibold text-foreground">
                  a {formatDistance(entry.distance)}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
