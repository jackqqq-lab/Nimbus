"use client";

import "leaflet/dist/leaflet.css";
import { useQuery } from "@tanstack/react-query";
import { MapPin } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import type { MapPoint } from "@nimbus/shared";
import { EmptyState, Loading, Skeleton } from "@/components/ui/status";
import { Page } from "@/components/nimbus/shell";
import { assetUrl } from "@/lib/api";
import { mapQuery } from "@/lib/queries";

const CELL = 72;
const ICON = 56;
// About 10 meters, so photos at the edge of a cluster are still selected.
const MARGIN = 0.0001;

export default function MapPage() {
  const t = useTranslations("map");
  const nav = useTranslations("nav");
  const emptyTitle = useTranslations("empty.titles")("map");
  const { data } = useQuery(mapQuery);
  const loading = useTranslations("common")("loading");
  return (
    <Page title={nav("map")} meta={data && t("count", { count: data.length })}>
      {data?.length === 0 && (
        <EmptyState icon={MapPin} title={emptyTitle}>
          {t("empty")}
        </EmptyState>
      )}
      {!data && (
        <Loading
          label={loading}
          className="fixed top-23 right-3 bottom-[calc(84px+env(safe-area-inset-bottom))] left-3 md:bottom-3 md:left-24 lg:left-65"
        >
          <Skeleton className="size-full rounded-xl" />
        </Loading>
      )}
      {data && data.length > 0 && <PhotoMap points={data} />}
    </Page>
  );
}

function PhotoMap({ points }: { points: MapPoint[] }) {
  const t = useTranslations("map");
  const router = useRouter();
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cleanUp = () => {};
    let cancelled = false;
    // Leaflet needs window, so it is only loaded in the browser.
    void import("leaflet").then(({ default: L }) => {
      if (cancelled || !container.current) return;
      const map = L.map(container.current, { worldCopyJump: true });
      cleanUp = () => map.remove();
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);
      const markers = L.layerGroup().addTo(map);

      const draw = () => {
        const clusters = new Map<string, MapPoint[]>();
        const visible = map.getBounds().pad(0.2);
        for (const point of points) {
          if (!visible.contains([point.latitude, point.longitude])) continue;
          const { x, y } = map.project([point.latitude, point.longitude]);
          const key = `${Math.floor(x / CELL)}:${Math.floor(y / CELL)}`;
          const cluster = clusters.get(key);
          if (cluster) cluster.push(point);
          else clusters.set(key, [point]);
        }
        markers.clearLayers();
        for (const cluster of clusters.values()) {
          const bounds = L.latLngBounds(cluster.map(({ latitude, longitude }) => [latitude, longitude]));
          const icon = document.createElement("div");
          icon.className = "size-full overflow-hidden rounded-sm border-2 border-on-dark bg-surface-muted shadow-lg";
          const image = document.createElement("img");
          image.src = assetUrl(cluster[0]!.id, "thumbnail");
          image.alt = "";
          image.className = "size-full object-cover";
          const badge = document.createElement("span");
          badge.className =
            "absolute -top-2 -right-2 min-w-6 rounded-pill bg-accent px-1.5 text-center text-caption/6 font-bold text-accent-fg";
          badge.textContent = String(cluster.length);
          icon.append(image, badge);

          const title = t("open", { count: cluster.length });
          L.marker(bounds.getCenter(), {
            title,
            alt: title,
            icon: L.divIcon({ html: icon, className: "", iconSize: [ICON, ICON] }),
          })
            .on("click", () => {
              const area = [
                bounds.getWest() - MARGIN,
                bounds.getSouth() - MARGIN,
                bounds.getEast() + MARGIN,
                bounds.getNorth() + MARGIN,
              ];
              router.push(`/?bbox=${area.map((value) => value.toFixed(6)).join(",")}`);
            })
            .addTo(markers);
        }
      };
      map.on("moveend", draw);
      map.fitBounds(L.latLngBounds(points.map(({ latitude, longitude }) => [latitude, longitude])), {
        padding: [60, 60],
        maxZoom: 15,
      });
    });
    return () => {
      cancelled = true;
      cleanUp();
    };
  }, [points, router, t]);

  return (
    <div
      ref={container}
      className="isolate fixed top-23 right-3 bottom-[calc(84px+env(safe-area-inset-bottom))] left-3 overflow-hidden rounded-xl border border-border shadow-float md:bottom-3 md:left-24 lg:left-65"
    />
  );
}
