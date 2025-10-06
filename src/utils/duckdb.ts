import * as duckdb from '@duckdb/duckdb-wasm';

export class DuckDBManager {
  private db: duckdb.AsyncDuckDB | null = null;
  private conn: duckdb.AsyncDuckDBConnection | null = null;
  private initialized = false;
  private geojsonData: any = null;
  private spatialEnabled = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    try {
      // Use local files instead of CDN to avoid CORS issues
      const basePath = import.meta.env.BASE_URL || '/';
      
      // Try to use EH bundle first (more stable than MVP), fallback to MVP
      const MANUAL_BUNDLES: duckdb.DuckDBBundles = {
        eh: {
          mainModule: `${basePath}duckdb/duckdb-eh.wasm`,
          mainWorker: `${basePath}duckdb/duckdb-browser-eh.worker.js`,
        },
        mvp: {
          mainModule: `${basePath}duckdb/duckdb-mvp.wasm`,
          mainWorker: `${basePath}duckdb/duckdb-browser-mvp.worker.js`,
        }
      };
      
      // Try to use EH bundle first, fallback to MVP if not available
      let bundle = MANUAL_BUNDLES.eh;
      let bundleType = 'EH';
      
      // Check if EH files exist, otherwise use MVP
      try {
        const ehBundle = MANUAL_BUNDLES.eh;
        if (ehBundle?.mainModule) {
          const ehResponse = await fetch(ehBundle.mainModule);
          if (!ehResponse.ok) {
            throw new Error('EH bundle not available');
          }
        } else {
          throw new Error('EH bundle not configured');
        }
      } catch {
        console.log('EH bundle not available, falling back to MVP bundle');
        bundle = MANUAL_BUNDLES.mvp;
        bundleType = 'MVP';
      }
      
      if (!bundle) {
        throw new Error('No compatible DuckDB bundle available');
      }
      
      console.log(`Creating DuckDB worker with ${bundleType} bundle:`, bundle.mainWorker);
      
      // Create worker with enhanced error handling
      const worker = new Worker(bundle.mainWorker!);
      
      // Enhanced worker error handlers
      worker.onerror = (error) => {
        console.error('Worker error:', error);
      };
      
      worker.onmessageerror = (error) => {
        console.error('Worker message error:', error);
      };
      
      const logger = new duckdb.ConsoleLogger(duckdb.LogLevel.ERROR);
      this.db = new duckdb.AsyncDuckDB(logger, worker);
      
      console.log(`Instantiating DuckDB with ${bundleType} bundle:`, bundle.mainModule);
      
      // Initialize with the main module
      await this.db.instantiate(bundle.mainModule!);
      this.conn = await this.db.connect();

      // Install and load spatial extension with error handling
      try {
        await this.conn.query('INSTALL spatial;');
        await this.conn.query('LOAD spatial;');
        this.spatialEnabled = true;
        console.log('Spatial extension loaded successfully');
      } catch (spatialError) {
        console.warn('Could not load spatial extension:', spatialError);
        this.spatialEnabled = false;
        // Continue without spatial functions for now
      }

      console.log(`DuckDB spatial enabled: ${this.spatialEnabled}`);
      this.initialized = true;
      console.log('DuckDB initialized successfully');
    } catch (error) {
      console.error('Failed to initialize DuckDB:', error);
      this.initialized = false;
      
      // If initialization fails, try to clean up and provide fallback
      try {
        if (this.conn) {
          await this.conn.close();
          this.conn = null;
        }
        if (this.db) {
          await this.db.terminate();
          this.db = null;
        }
      } catch (cleanupError) {
        console.warn('Error during cleanup:', cleanupError);
      }
      
      throw new Error(`DuckDB initialization failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  async loadGeoJSONData(geojsonUrl: string): Promise<void> {
    if (!this.conn) throw new Error('DuckDB not initialized');

    try {
      console.log(`Fetching GeoJSON data from: ${geojsonUrl}`);
      // Fetch GeoJSON data
      const response = await fetch(geojsonUrl);
      if (!response.ok) {
        throw new Error(`Failed to fetch GeoJSON: ${response.statusText}`);
      }
      this.geojsonData = await response.json();
      console.log(`GeoJSON data fetched successfully. Features count: ${this.geojsonData.features?.length || 0}`);
      
      if (this.spatialEnabled) {
        console.log('Using spatial extension for data loading...');
        // Use spatial extension if available
        await this.conn.query(`
          CREATE OR REPLACE TABLE cinema (
            geometry GEOMETRY,
            name VARCHAR,
            id VARCHAR
          )
        `);
        
        console.log(`Inserting ${this.geojsonData.features.length} features into cinema table...`);
        // Insert each feature
        let insertedCount = 0;
        for (const feature of this.geojsonData.features) {
          const props = feature.properties || {};
          const geometryWKT = `POINT(${feature.geometry.coordinates[0]} ${feature.geometry.coordinates[1]})`;
          
          try {
            await this.conn.query(`
              INSERT INTO cinema VALUES (
                ST_GeomFromText('${geometryWKT}'),
                '${(props.name || '').replace(/'/g, "''")}',
                '${(props.id || '').replace(/'/g, "''")}'
              )
            `);
            insertedCount++;
          } catch (error) {
            console.error('Error inserting feature:', error, { feature, geometryWKT });
          }
        }
        console.log(`Successfully inserted ${insertedCount} features`);
      } else {
        // Fallback: Store coordinates as numbers
        await this.conn.query(`
          CREATE OR REPLACE TABLE cinema (
            lon DOUBLE,
            lat DOUBLE,
            name VARCHAR,
            id VARCHAR
          )
        `);
        
        for (const feature of this.geojsonData.features) {
          const props = feature.properties || {};
          const [lon, lat] = feature.geometry.coordinates;
          
          await this.conn.query(`
            INSERT INTO cinema VALUES (
              ${lon},
              ${lat},
              '${(props.name || '').replace(/'/g, "''")}',
              '${(props.id || '').replace(/'/g, "''")}'
            )
          `);
        }
      }
      
      console.log(`Loaded ${this.geojsonData.features.length} features`);
    } catch (error) {
      console.error('Error loading GeoJSON data:', error);
      throw error;
    }
  }

  async generateVectorTile(z: number, x: number, y: number): Promise<Uint8Array | null> {
    if (!this.conn) throw new Error('DuckDB not initialized');

    try {
      if (!this.spatialEnabled) {
        // Fallback: Return empty tile or simple GeoJSON
        console.warn('Spatial extension not available, returning empty tile');
        return new Uint8Array(0);
      }

      // Calculate the tile bounds using Web Mercator projection
      const tileBounds = this.tileToWebMercatorBounds(z, x, y);
      
      // Check how many features are in the bounds
      const countQuery = `
        SELECT COUNT(*) as count
        FROM cinema
        WHERE ST_X(geometry) >= ${tileBounds.wgs84.minX} 
          AND ST_X(geometry) <= ${tileBounds.wgs84.maxX}
          AND ST_Y(geometry) >= ${tileBounds.wgs84.minY}
          AND ST_Y(geometry) <= ${tileBounds.wgs84.maxY}
      `;
      
      const countResult = await this.conn.query(countQuery);
      
      let featureCount: number | undefined = undefined;
      
      // Get the result array
      const countArray = countResult.toArray();
      
      if (countArray.length > 0) {
        const firstRow = countArray[0];
        
        // Try multiple methods to extract count value
        featureCount = (firstRow as any)[0];
        if (featureCount === undefined) {
          featureCount = (firstRow as any).count;
        }
        if (featureCount === undefined) {
          try {
            const values = Object.values(firstRow);
            featureCount = values[0] as number;
          } catch (e) {
            // Silent fallback
          }
        }
        
        // Convert BigInt to number if necessary
        if (typeof featureCount === 'bigint') {
          featureCount = Number(featureCount);
        }
      }
      
      if (featureCount === 0) {
        console.log('No features in tile bounds, returning empty tile');
        return new Uint8Array(0);
      }
      
      // Use simple bounding box approach with BOX_2D
      const query = `
        SELECT ST_AsMVT(tile_geom, 'cinema', 4096, 'geom')
        FROM (
          SELECT 
            ST_AsMVTGeom(
              geometry,
              ST_MakeBox2D(ST_Point(${tileBounds.wgs84.minX}, ${tileBounds.wgs84.minY}), ST_Point(${tileBounds.wgs84.maxX}, ${tileBounds.wgs84.maxY})),
              4096::BIGINT,
              256::BIGINT,
              true
            ) AS geom,
            name
          FROM cinema
          WHERE ST_X(geometry) >= ${tileBounds.wgs84.minX} 
            AND ST_X(geometry) <= ${tileBounds.wgs84.maxX}
            AND ST_Y(geometry) >= ${tileBounds.wgs84.minY}
            AND ST_Y(geometry) <= ${tileBounds.wgs84.maxY}
        ) AS tile_geom
        WHERE geom IS NOT NULL
      `;

      const result = await this.conn.query(query);
      const resultArray = result.toArray();
      
      if (resultArray.length > 0) {
        const firstRow = resultArray[0];
        let mvtData = (firstRow as any)[0];
        
        if (mvtData === undefined) {
          // Try alternative extraction methods
          try {
            const values = Object.values(firstRow);
            mvtData = values[0];
          } catch (e) {
            // Silent fallback
          }
        }
        
        if (mvtData && mvtData instanceof Uint8Array) {
          return mvtData;
        } else if (mvtData && ArrayBuffer.isView(mvtData)) {
          // Convert other typed arrays to Uint8Array
          const tileData = new Uint8Array(mvtData.buffer, mvtData.byteOffset, mvtData.byteLength);
          return tileData;
        } else if (mvtData) {
          // Try to convert to Uint8Array
          try {
            const tileData = new Uint8Array(mvtData);
            return tileData;
          } catch (e) {
            // Silent fallback
          }
        }
      }
      
      return new Uint8Array(0);
    } catch (error) {
      console.error('Error generating vector tile:', error);
      // Return empty tile on error instead of null to prevent map display issues
      return new Uint8Array(0);
    }
  }

  private tileToWebMercatorBounds(z: number, x: number, y: number) {
    const n = Math.pow(2, z);
    const lonMin = (x / n) * 360.0 - 180.0;
    const lonMax = ((x + 1) / n) * 360.0 - 180.0;
    const latMin = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + 1) / n))) * 180.0 / Math.PI;
    const latMax = Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180.0 / Math.PI;
    
    // Convert to Web Mercator (EPSG:3857)
    const minX = lonMin * 20037508.34 / 180;
    const maxX = lonMax * 20037508.34 / 180;
    const minY = Math.log(Math.tan((90 + latMin) * Math.PI / 360)) / (Math.PI / 180) * 20037508.34 / 180;
    const maxY = Math.log(Math.tan((90 + latMax) * Math.PI / 360)) / (Math.PI / 180) * 20037508.34 / 180;
    
    return {
      minX,
      minY,
      maxX,
      maxY,
      // Also return WGS84 bounds for debugging
      wgs84: {
        minX: lonMin,
        minY: latMin,
        maxX: lonMax,
        maxY: latMax
      }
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