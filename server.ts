import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import axios from "axios";

async function startServer() {
  const app = express();
  const PORT = 3000;

  // API routes
  app.get("/api/weather", async (req, res) => {
    try {
      const slug = "1719343201";
      const url = `https://app.weathercloud.net/device/values?code=${slug}`;
      
      console.log(`Fetching weather from: ${url}`);
      
      const response = await axios.get(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'application/json, text/javascript, */*; q=0.01',
          'Referer': `https://app.weathercloud.net/d${slug}`,
          'X-Requested-With': 'XMLHttpRequest'
        },
        timeout: 10000
      });

      console.log("Weather data received successfully from Weathercloud values endpoint");
      const wd = response.data;
      res.json({
        temp: wd.temp?.toString() || "0",
        hum: wd.hum?.toString() || "0",
        heat_index: (wd.chill !== undefined ? wd.chill : wd.temp)?.toString() || "0",
        wspd: wd.wspd?.toString() || "0",
        wdir: wd.wdir?.toString() || "0",
        weather_code: (wd.weather_code || "0").toString(),
        source: "Weathercloud"
      });
    } catch (error: any) {
      console.error("Error fetching weather from Weathercloud:", error.message);
      
      // Fallback to Open-Meteo for Ararat, VIC so the UI isn't broken
      try {
        console.log("Falling back to Open-Meteo...");
        const fallbackRes = await axios.get('https://api.open-meteo.com/v1/forecast?latitude=-37.28&longitude=142.93&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,wind_direction_10m&wind_speed_unit=kn&timezone=Australia%2FSydney');
        
        const current = fallbackRes.data.current;
        res.json({
          temp: current.temperature_2m.toString(),
          hum: current.relative_humidity_2m.toString(),
          heat_index: current.apparent_temperature.toString(),
          wspd: current.wind_speed_10m.toString(),
          wdir: current.wind_direction_10m.toString(),
          weather_code: current.weather_code.toString(),
          source: "Open-Meteo Fallback"
        });
      } catch (fallbackError: any) {
        res.status(500).json({ error: "Failed to fetch weather data from any source" });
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
