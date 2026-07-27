import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import axios from "axios";

async function startServer() {
  const app = express();
  const PORT = 3000;

  // In-memory weather cache
  let weatherCache: { data: any; timestamp: number } | null = null;
  const CACHE_TTL_MS = 3 * 60 * 1000; // 3 minutes

  // API routes
  app.get("/api/weather", async (req, res) => {
    // Return cached weather if fresh
    if (weatherCache && (Date.now() - weatherCache.timestamp < CACHE_TTL_MS)) {
      return res.json(weatherCache.data);
    }

    const slug = "1719343201";
    const url = `https://app.weathercloud.net/device/values?code=${slug}`;

    try {
      const response = await axios.get(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'application/json, text/javascript, */*; q=0.01',
          'Referer': `https://app.weathercloud.net/d${slug}`,
          'X-Requested-With': 'XMLHttpRequest'
        },
        timeout: 2500
      });

      const wd = response.data;
      const result = {
        temp: wd.temp?.toString() || "0",
        hum: wd.hum?.toString() || "0",
        heat_index: (wd.chill !== undefined ? wd.chill : wd.temp)?.toString() || "0",
        wspd: wd.wspd?.toString() || "0",
        wdir: wd.wdir?.toString() || "0",
        weather_code: (wd.weather_code || "0").toString(),
        source: "Weathercloud"
      };

      weatherCache = { data: result, timestamp: Date.now() };
      return res.json(result);
    } catch (error: any) {
      console.warn("Weathercloud unavailable, using Open-Meteo fallback:", error.message);
      
      // Fallback to Open-Meteo for Ararat, VIC so the UI isn't broken
      try {
        const fallbackRes = await axios.get(
          'https://api.open-meteo.com/v1/forecast?latitude=-37.28&longitude=142.93&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,wind_direction_10m&wind_speed_unit=kn&timezone=Australia%2FSydney',
          { timeout: 3000 }
        );
        
        const current = fallbackRes.data.current;
        const result = {
          temp: current.temperature_2m.toString(),
          hum: current.relative_humidity_2m.toString(),
          heat_index: current.apparent_temperature.toString(),
          wspd: current.wind_speed_10m.toString(),
          wdir: current.wind_direction_10m.toString(),
          weather_code: current.weather_code.toString(),
          source: "Open-Meteo Fallback"
        };

        weatherCache = { data: result, timestamp: Date.now() };
        return res.json(result);
      } catch (fallbackError: any) {
        if (weatherCache) {
          return res.json(weatherCache.data);
        }
        return res.status(500).json({ error: "Failed to fetch weather data from any source" });
      }
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
