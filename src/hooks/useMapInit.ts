import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { Protocol } from "pmtiles";
import { setupPopupHandler } from "../utils/popup";
import { setupPointerHandler } from "../utils/pointer";
import { onMapLoad as onMapLoadUtil } from "../utils/onMapLoad";
import { VectorTileSource } from "../utils/vectorTileSource";

const useMapInit = (onMapLoad?: (map: maplibregl.Map) => void) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const vectorTileSourceRef = useRef<VectorTileSource | null>(null);

  useEffect(() => {
    const protocol = new Protocol();
    maplibregl.addProtocol("pmtiles", protocol.tile);

    const map = new maplibregl.Map({
      container: mapContainerRef.current!,
      style: "styles/style.json",
      center: [139.75439, 35.68601],
      zoom: 10,
      minZoom: 4,
      hash: true,
    });

    mapRef.current = map;

    map.addControl(new maplibregl.NavigationControl(), "top-right");

    map.on("load", async () => {
      // Initialize the vector tile source
      vectorTileSourceRef.current = new VectorTileSource(map, "cinema");
      await vectorTileSourceRef.current.initialize();

      // Add the cinema layer
      map.addLayer({
        id: "cinema_labels",
        type: "symbol",
        source: "cinema",
        "source-layer": "cinema",
        layout: {
          "text-field": ["get", "name"],
          "text-font": ["Noto Sans Regular"],
          "text-size": 9.5,
          "text-variable-anchor": ["top", "right", "bottom", "left"],
          "text-justify": "auto",
          "text-radial-offset": 1.0,
          "text-allow-overlap": true,
          "icon-image": [
            "case",
            [
              "any",
              ["in", "ローソン", ["get", "name"]],
              ["in", "LAWSON", ["get", "name"]],
              ["in", "Lawson", ["get", "name"]]
            ],
            "water",
            [
              "any",
              ["in", "ファミリーマート", ["get", "name"]],
              ["in", "FamilyMart", ["get", "name"]],
              ["in", "ファミマ", ["get", "name"]]
            ],
            "green",
            [
              "any",
              ["in", "セブンイレブン", ["get", "name"]],
              ["in", "7-Eleven", ["get", "name"]],
              ["in", "Seven-Eleven", ["get", "name"]],
              ["in", "セブン-イレブン", ["get", "name"]]
            ],
            "red",
            [
              "any",
              ["in", "ミニストップ", ["get", "name"]],
              ["in", "Mini Stop", ["get", "name"]],
              ["in", "Ministop", ["get", "name"]]
            ],
            "blue",
            ["any", ["in", "サンクス", ["get", "name"]]],
            "gold",
            "black"
          ],
          "icon-size": 0.1,
          "icon-allow-overlap": true
        },
        paint: {
          "text-color": "#000",
          "text-opacity": ["step", ["zoom"], 0, 15, 1]
        },
        minzoom: 8
      });

      onMapLoadUtil(map);
      onMapLoad?.(map);
      
      // Setup handlers after layers are added
      setupPopupHandler(map);
      setupPointerHandler(map);
    });

    return () => {
      if (vectorTileSourceRef.current) {
        vectorTileSourceRef.current.remove();
      }
      map.remove();
    };
  }, [onMapLoad]);

  return { mapContainerRef, mapRef };
};

export default useMapInit;