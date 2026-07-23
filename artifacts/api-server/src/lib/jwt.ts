import jwt from "jsonwebtoken";

const SECRET = process.env.SESSION_SECRET;
if (!SECRET) {
  throw new Error("SESSION_SECRET environment variable is required for JWT signing.");
}

export interface StationTokenPayload {
  stationId: number;
  stationName: string;
}

/** Issue a signed JWT for a station. Expires in 30 days. */
export function signStationToken(stationId: number, stationName: string): string {
  return jwt.sign({ stationId, stationName }, SECRET!, { expiresIn: "30d" });
}

/**
 * Verify a station JWT and return its payload.
 * Returns null if the token is missing, tampered, or expired.
 */
export function verifyStationToken(token: string): StationTokenPayload | null {
  try {
    const payload = jwt.verify(token, SECRET!) as jwt.JwtPayload & StationTokenPayload;
    if (typeof payload.stationId !== "number") return null;
    return { stationId: payload.stationId, stationName: payload.stationName ?? "" };
  } catch {
    return null;
  }
}
