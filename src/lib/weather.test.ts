import { afterEach, describe, expect, it, vi } from "vitest";
import {
  extractWeatherPlace,
  getCurrentWeather,
  isForecastRequest,
  isWeatherRequest,
  weatherDescription,
} from "./weather";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("weather chat helpers", () => {
  it("recognizes current weather questions", () => {
    expect(isWeatherRequest("What's the weather in Dhaka today?")).toBe(true);
    expect(isWeatherRequest("Can you suggest a CSE learning plan?")).toBe(false);
    expect(isForecastRequest("What's the forecast for Dhaka tomorrow?")).toBe(true);
    expect(isForecastRequest("What's the weather in Dhaka today?")).toBe(false);
  });

  it("extracts a place from common weather questions", () => {
    expect(extractWeatherPlace("What's the weather in Dhaka today?")).toBe("Dhaka");
    expect(extractWeatherPlace("Will it rain near Sylhet, Bangladesh tonight?")).toBe(
      "Sylhet, Bangladesh",
    );
    expect(extractWeatherPlace("What's the weather today?")).toBeNull();
  });

  it("describes common weather codes", () => {
    expect(weatherDescription(0)).toBe("clear sky");
    expect(weatherDescription(3)).toBe("overcast");
    expect(weatherDescription(61)).toBe("rain");
    expect(weatherDescription(95)).toBe("thunderstorms");
  });

  it("looks up a city's coordinates and returns current conditions", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            results: [{ name: "Dhaka", country: "Bangladesh", latitude: 23.71, longitude: 90.41 }],
          }),
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            current: {
              temperature_2m: 31,
              apparent_temperature: 36,
              relative_humidity_2m: 70,
              precipitation: 0,
              weather_code: 3,
              wind_speed_10m: 10,
            },
          }),
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    const result = await getCurrentWeather({ place: "Dhaka" });

    expect(result).toContain("Current weather for **Dhaka, Bangladesh**");
    expect(result).toContain("31°C (feels like 36°C)");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
