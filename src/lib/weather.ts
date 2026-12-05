import { z } from "zod";
import { loggedFetch } from "./server-logger";

export type WeatherCoordinates = {
  latitude: number;
  longitude: number;
};

const geocodingResponseSchema = z.object({
  results: z
    .array(
      z.object({
        name: z.string(),
        admin1: z.string().optional(),
        country: z.string().optional(),
        latitude: z.number(),
        longitude: z.number(),
      }),
    )
    .optional(),
});

const forecastResponseSchema = z.object({
  current: z.object({
    temperature_2m: z.number(),
    apparent_temperature: z.number(),
    relative_humidity_2m: z.number(),
    precipitation: z.number(),
    weather_code: z.number(),
    wind_speed_10m: z.number(),
  }),
});

export function isWeatherRequest(text: string): boolean {
  return /\b(weather|forecast|temperature|raining|rainfall|snowing|snowfall|windy|humidity)\b/i.test(
    text,
  );
}

export function isForecastRequest(text: string): boolean {
  return /\b(forecast|tomorrow|next week|in \d+ days?)\b/i.test(text);
}

export function extractWeatherPlace(text: string): string | null {
  const normalized = text.replace(/[?!.,]+$/g, "").trim();
  const match = normalized.match(/\b(?:in|at|for|around|near)\s+(.+)$/i);
  const place = match?.[1]
    ?.replace(/\b(today|tonight|tomorrow|right now|now)\b.*$/i, "")
    .replace(/[.!?,]+$/g, "")
    .trim();
  return place || null;
}

export function weatherDescription(code: number): string {
  if (code === 0) return "clear sky";
  if (code === 1) return "mainly clear";
  if (code === 2) return "partly cloudy";
  if (code === 3) return "overcast";
  if (code <= 48) return "foggy";
  if (code <= 57) return "drizzle";
  if (code <= 67) return "rain";
  if (code <= 77) return "snow";
  if (code <= 82) return "rain showers";
  if (code <= 86) return "snow showers";
  if (code <= 99) return "thunderstorms";
  return "unknown conditions";
}

export async function getCurrentWeather({
  place,
  coordinates,
}: {
  place?: string;
  coordinates?: WeatherCoordinates;
}): Promise<string | null> {
  let resolvedCoordinates = coordinates;
  let locationLabel = "your shared location";

  if (!resolvedCoordinates && place) {
    const geocodingUrl = new URL("https://geocoding-api.open-meteo.com/v1/search");
    geocodingUrl.search = new URLSearchParams({
      name: place,
      count: "1",
      language: "en",
      format: "json",
    }).toString();
    const geocodingResponse = await loggedFetch(
      geocodingUrl.toString(),
      { signal: AbortSignal.timeout(10_000) },
      { kind: "weather", op: "geocode", provider: "open-meteo" },
    );
    if (!geocodingResponse.ok)
      throw new Error(`Weather location lookup failed (${geocodingResponse.status})`);
    const geocoding = geocodingResponseSchema.parse(await geocodingResponse.json());
    const result = geocoding.results?.[0];
    if (!result) return null;
    resolvedCoordinates = { latitude: result.latitude, longitude: result.longitude };
    locationLabel = [result.name, result.admin1, result.country].filter(Boolean).join(", ");
  }

  if (!resolvedCoordinates) return null;

  const forecastUrl = new URL("https://api.open-meteo.com/v1/forecast");
  forecastUrl.search = new URLSearchParams({
    latitude: String(resolvedCoordinates.latitude),
    longitude: String(resolvedCoordinates.longitude),
    current:
      "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m",
    timezone: "auto",
  }).toString();
  const forecastResponse = await loggedFetch(
    forecastUrl.toString(),
    { signal: AbortSignal.timeout(10_000) },
    { kind: "weather", op: "current", provider: "open-meteo" },
  );
  if (!forecastResponse.ok)
    throw new Error(`Current weather lookup failed (${forecastResponse.status})`);
  const { current } = forecastResponseSchema.parse(await forecastResponse.json());

  return [
    `Current weather for **${locationLabel}**: **${weatherDescription(current.weather_code)}**, ${current.temperature_2m}°C (feels like ${current.apparent_temperature}°C).`,
    `Humidity: ${current.relative_humidity_2m}%, precipitation: ${current.precipitation} mm, wind: ${current.wind_speed_10m} km/h.`,
  ].join("\n\n");
}
