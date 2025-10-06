import * as duckdb from '@duckdb/duckdb-wasm';

export class DuckDBManager {
  private db: duckdb.AsyncDuckDB | null = null;
  private conn: duckdb.AsyncDuckDBConnection | null = null;
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    const JSDELIVR_BUNDLES = duckdb.getJsDelivrBundles();
    
    // Select a bundle based on browser checks
    const bundle = await duckdb.selectBundle(JSDELIVR_BUNDLES);
    
    // Instantiate the asynchronous version of DuckDB-Wasm
    const worker = new Worker(bundle.mainWorker!);
    const logger = new duckdb.ConsoleLogger();
    this.db = new duckdb.AsyncDuckDB(logger, worker);
    
    await this.db.instantiate(bundle.mainModule, bundle.pthreadWorker);
    this.conn = await this.db.connect();

    // Install spatial extension
    await this.conn.query('INSTALL spatial;');
    await this.conn.query('LOAD spatial;');

    this.initialized = true;
  }

  async loadGeoJSONData(geojsonUrl: string): Promise<void> {
    if (!this.conn) throw new Error('DuckDB not initialized');

    // Create table from GeoJSON
    await this.conn.query(`
      CREATE OR REPLACE TABLE cinema AS 
      SELECT * FROM ST_Read('${geojsonUrl}')
    `);
  }

  async generateVectorTile(z: number, x: number, y: number): Promise<Uint8Array | null> {
    if (!this.conn) throw new Error('DuckDB not initialized');

    try {
      // Calculate the tile bounds using Web Mercator projection
      const tileBounds = this.tileToWebMercatorBounds(z, x, y);
      
      const query = `
        SELECT ST_AsMVT(tile_geom, 'cinema', 4096, 'geom')
        FROM (
          SELECT 
            ST_AsMVTGeom(
              geometry,
              ST_MakeEnvelope(${tileBounds.minX}, ${tileBounds.minY}, ${tileBounds.maxX}, ${tileBounds.maxY}, 4326),
              4096,
              256,
              true
            ) AS geom,
            name,
            category,
            brand
          FROM cinema
          WHERE ST_Intersects(
            geometry,
            ST_MakeEnvelope(${tileBounds.minX}, ${tileBounds.minY}, ${tileBounds.maxX}, ${tileBounds.maxY}, 4326)
          )
        ) AS tile_geom
        WHERE geom IS NOT NULL
      `;

      const result = await this.conn.query(query);
      const mvtData = result.toArray()[0];
      
      if (mvtData && mvtData[0]) {
        return new Uint8Array(mvtData[0]);
      }
      
      return null;
    } catch (error) {
      console.error('Error generating vector tile:', error);
      return null;
    }
  }

  private tileToWebMercatorBounds(z: number, x: number, y: number) {
    const n = Math.pow(2, z);
    const lonMin = (x / n) * 360.0 - 180.0;
    const lonMax = ((x + 1) / n) * 360.0 - 180.0;
    const latMin = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + 1) / n))) * 180.0 / Math.PI;
    const latMax = Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180.0 / Math.PI;
    
    return {
      minX: lonMin,
      minY: latMin,
      maxX: lonMax,
      maxY: latMax
    };
  }

  async close(): Promise<void> {
    if (this.conn) {
      await this.conn.close();
      this.conn = null;
    }
    if (this.db) {
      await this.db.terminate();
      this.db = null;
    }
    this.initialized = false;
  }
}

// Singleton instance
export const duckDBManager = new DuckDBManager();