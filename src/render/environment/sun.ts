// Time of day: where the sun really is over the Lane Cove River in mid-December, and the
// light, haze and water colours that go with it. Chosen with `?time=morning|afternoon|evening`.
import { Color, Vector3 } from "three";

export type TimeOfDay = "morning" | "afternoon" | "evening";

/** The club, close enough for sun angles. */
const LATITUDE = -33.836;
const LONGITUDE = 151.169;
/** 15 December; Sydney is on daylight time (UTC+11). */
const DAY_OF_YEAR = 349;
const UTC_OFFSET = 11;

/** Sun bearing (degrees clockwise from true north) and elevation at a local clock time in hours. */
export function sunPosition(clockHours: number, latitude = LATITUDE, longitude = LONGITUDE, dayOfYear = DAY_OF_YEAR, utcOffset = UTC_OFFSET) {
  const rad = Math.PI / 180;
  // NOAA general solar position equations.
  const year = ((2 * Math.PI) / 365) * (dayOfYear - 1 + (clockHours - 12) / 24);
  const equationOfTime = 229.18 * (0.000075 + 0.001868 * Math.cos(year) - 0.032077 * Math.sin(year) - 0.014615 * Math.cos(2 * year) - 0.040849 * Math.sin(2 * year));
  const declination =
    0.006918 - 0.399912 * Math.cos(year) + 0.070257 * Math.sin(year) - 0.006758 * Math.cos(2 * year) + 0.000907 * Math.sin(2 * year) -
    0.002697 * Math.cos(3 * year) + 0.00148 * Math.sin(3 * year);
  const solarMinutes = clockHours * 60 + equationOfTime + 4 * longitude - 60 * utcOffset;
  const hourAngle = (solarMinutes / 4 - 180) * rad;
  const lat = latitude * rad;
  const elevation = Math.asin(Math.sin(lat) * Math.sin(declination) + Math.cos(lat) * Math.cos(declination) * Math.cos(hourAngle));
  const azimuth = Math.atan2(Math.sin(hourAngle), Math.cos(hourAngle) * Math.sin(lat) - Math.tan(declination) * Math.cos(lat)) + Math.PI;
  return { azimuth: ((azimuth / rad) % 360 + 360) % 360, elevation: elevation / rad };
}

export interface Lighting {
  time: TimeOfDay;
  /** Local clock time in hours (AEDT). */
  clock: number;
  azimuth: number;
  elevation: number;
  /** Unit vector toward the sun in Three space (+X east, +Y up, −Z north). */
  direction: Vector3;
  sunColour: number;
  sunIntensity: number;
  skyColour: number;
  groundColour: number;
  hemisphere: number;
  exposure: number;
  /** Haze colour as it appears on screen at the horizon, and its density for FogExp2. */
  haze: number;
  hazeDensity: number;
  turbidity: number;
  rayleigh: number;
  mie: number;
  /** Far-water colour and the colour under the surface. */
  waterHorizon: number;
  waterBody: number;
  /** Open-sky light on the shaded side of scenery, and the gain on its sunlit side (see environment/build.ts). */
  sceneryFill: number;
  sceneryGain: number;
  /** How strongly house windows glow, 0–1. */
  windowGlow: number;
  /** Light on a drop of spray, as a share of a clear afternoon's. */
  spray: [number, number, number];
}

const LOOKS: Record<TimeOfDay, Omit<Lighting, "time" | "azimuth" | "elevation" | "direction">> = {
  morning: {
    clock: 9, sunColour: 0xfff0d8, sunIntensity: 2.5, skyColour: 0xcfe4ff, groundColour: 0x3a5258, hemisphere: 0.62,
    exposure: 0.55, haze: 0xbfd4e2, hazeDensity: 0.00058, turbidity: 3.6, rayleigh: 1.5, mie: 0.005,
    waterHorizon: 0x8fa9b2, waterBody: 0x38543f, windowGlow: 0, sceneryFill: 0.85, sceneryGain: 1.3, spray: [1, 0.98, 0.94],
  },
  afternoon: {
    clock: 15.5, sunColour: 0xfff1dc, sunIntensity: 2.6, skyColour: 0xcfe6ff, groundColour: 0x34505a, hemisphere: 0.6,
    exposure: 0.66, haze: 0xc2d0df, hazeDensity: 0.00052, turbidity: 2.4, rayleigh: 2.1, mie: 0.004,
    waterHorizon: 0x8497a9, waterBody: 0x405f60, windowGlow: 0, sceneryFill: 0.85, sceneryGain: 1.3, spray: [1, 1, 1],
  },
  evening: {
    clock: 19.25, sunColour: 0xffa75e, sunIntensity: 3.4, skyColour: 0xc3c4e2, groundColour: 0x5a4a4a, hemisphere: 0.78,
    exposure: 0.76, haze: 0xd9b9a2, hazeDensity: 0.00066, turbidity: 6, rayleigh: 2.2, mie: 0.006,
    waterHorizon: 0x9a9aa6, waterBody: 0x36463a, windowGlow: 0.85, sceneryFill: 1.15, sceneryGain: 1.4, spray: [0.62, 0.5, 0.42],
  },
};

export function parseTime(value: string | null): TimeOfDay {
  return value === "morning" || value === "evening" ? value : "afternoon";
}

/** Sail on a compressed summer day. The first few minutes cover the
 * afternoon, then the clock eases toward the last light above the Heads.
 * Taking elapsed sailing time makes seeking and restarting reversible. */
export function solarClock(start: TimeOfDay, seconds: number) {
  const morning = start === "morning";
  const elapsed = Math.max(0, seconds);
  if (morning && elapsed < 150) return LOOKS.morning.clock + 6.5 * elapsed / 150;
  const initial = LOOKS[morning ? "afternoon" : start].clock;
  const t = morning ? elapsed - 150 : elapsed;
  const tail = start === "evening" ? 115 : 134;
  return initial + (19.86 - initial) * (1 - 1 / (1 + t / tail) ** 2);
}

const ease = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

/** The three lighting channels in the cloud atlas, encoded as a signed
 * blend. Hold the blue of the day until the sun has cleared the hilltops. */
export function skyBlend(clock: number) {
  return clock < 13 ? ease((clock - 9) / 4) - 1 : ease((clock - 16.25) / 3);
}

function point(direction: Vector3, azimuth: number, elevation: number) {
  const az = (azimuth * Math.PI) / 180, el = (elevation * Math.PI) / 180;
  return direction.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
}

/** The native, WebGL and classic renderers share the same bearings. */
export function sailSun(start: TimeOfDay, seconds: number, direction: Vector3) {
  const clock = solarClock(start, seconds);
  const { azimuth, elevation } = sunPosition(clock);
  point(direction, azimuth, elevation);
  return { clock, azimuth, elevation, blend: skyBlend(clock) };
}

const day = new Color(), other = new Color();
/** Blend colours in linear light. The vector and Lighting object are held
 * by the scenery, so advance both in place. */
export function advanceLight(light: Lighting, seconds: number, river: boolean) {
  const { clock, azimuth, elevation, blend } = sailSun(light.time, seconds, light.direction);
  light.clock = clock;
  light.azimuth = azimuth;
  light.elevation = elevation;
  const a = LOOKS.afternoon, b = blend < 0 ? LOOKS.morning : LOOKS.evening;
  const weight = Math.abs(blend);
  const value = (start: number, end: number) => start + weight * (end - start);
  const colour = (start: number, end: number) => day.setHex(start).lerp(other.setHex(end), weight).getHex();
  light.sunColour = colour(a.sunColour, b.sunColour);
  light.sunIntensity = value(river ? 3.3 : a.sunIntensity, b.sunIntensity);
  light.skyColour = colour(a.skyColour, b.skyColour);
  light.groundColour = colour(a.groundColour, b.groundColour);
  light.hemisphere = value(a.hemisphere, b.hemisphere);
  light.exposure = value(a.exposure, b.exposure);
  light.haze = colour(a.haze, b.haze);
  light.hazeDensity = value(river ? .00091 : a.hazeDensity, b.hazeDensity);
  light.waterHorizon = colour(river ? 0x6488a9 : a.waterHorizon, b.waterHorizon);
  light.waterBody = colour(a.waterBody, b.waterBody);
  light.sceneryFill = value(a.sceneryFill, b.sceneryFill);
  light.sceneryGain = value(a.sceneryGain, b.sceneryGain);
  light.windowGlow = value(a.windowGlow, b.windowGlow);
  return blend;
}

export function lightingFor(time: TimeOfDay): Lighting {
  const look = LOOKS[time];
  const { azimuth, elevation } = sunPosition(look.clock);
  const direction = point(new Vector3(), azimuth, elevation);
  return { time, azimuth, elevation, direction, ...look };
}
