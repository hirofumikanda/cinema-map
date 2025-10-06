import { Map, MapMouseEvent } from "maplibre-gl";

const ALLOW_LAYERS = ["cinema_labels"];

export const setupPointerHandler = (map: Map) => {
  map.on("mousemove", (e: MapMouseEvent) => {
    // Check if the layer exists before querying
    const availableLayers = ALLOW_LAYERS.filter(layerId => 
      map.getLayer(layerId) !== undefined
    );
    
    if (availableLayers.length === 0) {
      return; // No queryable layers available
    }
    
    const features = map.queryRenderedFeatures(e.point, {
      layers: availableLayers,
    });
    
    if (features.length > 0) {
      map.getCanvas().style.cursor = "pointer";
    } else {
      map.getCanvas().style.cursor = "";
    }
  });
};
