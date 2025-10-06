import { Map as MapLibreMap } from 'maplibre-gl';
import { duckDBManager } from './duckdb';

export class VectorTileSource {
  private map: MapLibreMap;
  private sourceId: string;
  private tileCache = new Map<string, Uint8Array>();

  constructor(map: MapLibreMap, sourceId: string) {
    this.map = map;
    this.sourceId = sourceId;
  }

  async initialize(): Promise<void> {
    console.log('Initializing VectorTileSource...');
    
    // Initialize DuckDB and load GeoJSON data
    console.log('Initializing DuckDB...');
    await duckDBManager.initialize();
    
    console.log('Loading GeoJSON data...');
    await duckDBManager.loadGeoJSONData('/cinema-map/data/cinema.geojson');
    
    console.log('VectorTileSource initialization complete');
    
    console.log('DuckDB initialization complete, setting up custom protocol...');

    // Set up a custom protocol for vector tiles
    this.setupCustomProtocol();

    // Add custom source to map
    console.log('Adding vector tile source to map...');
    this.map.addSource(this.sourceId, {
      type: 'vector',
      tiles: [`duckdb://tiles/{z}/{x}/{y}`],
      minzoom: 8,
      maxzoom: 14
    });
    console.log('Vector tile source added successfully');
  }

  private setupCustomProtocol(): void {
    // Register a custom protocol handler for 'duckdb://' URLs
    const originalFetch = window.fetch;
    
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      
      if (url.startsWith('duckdb://tiles/')) {
        const match = url.match(/duckdb:\/\/tiles\/(\d+)\/(\d+)\/(\d+)/);
        if (match) {
          const [, z, x, y] = match.map(Number);
          console.log(`Requesting vector tile: z=${z}, x=${x}, y=${y}`);
          
          try {
            const cacheKey = `${z}-${x}-${y}`;
            
            // Check cache first
            if (this.tileCache.has(cacheKey)) {
              const cachedData = this.tileCache.get(cacheKey)!;
              console.log(`Serving cached tile: ${cacheKey}, size: ${cachedData.length} bytes`);
              return new Response(new Uint8Array(cachedData).buffer, {
                headers: { 'Content-Type': 'application/x-protobuf' }
              });
            }

            // Generate vector tile using DuckDB
            const mvtData = await duckDBManager.generateVectorTile(z, x, y);
            
            if (mvtData && mvtData.length > 0) {
              console.log(`Generated new tile: ${cacheKey}, size: ${mvtData.length} bytes`);
              // Cache the tile
              this.tileCache.set(cacheKey, mvtData);
              return new Response(new Uint8Array(mvtData).buffer, {
                headers: { 'Content-Type': 'application/x-protobuf' }
              });
            } else {
              console.log(`Empty tile generated for: ${cacheKey}`);
              // Return empty tile
              return new Response(new ArrayBuffer(0), {
                headers: { 'Content-Type': 'application/x-protobuf' }
              });
            }
          } catch (error) {
            console.error('Error generating vector tile:', error);
            return new Response(null, { status: 500 });
          }
        }
      }
      
      // Fall back to original fetch for other requests
      return originalFetch(input, init);
    };
  }

  clearCache(): void {
    this.tileCache.clear();
  }

  remove(): void {
    if (this.map.getSource(this.sourceId)) {
      this.map.removeSource(this.sourceId);
    }
    this.clearCache();
  }
}