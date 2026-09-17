import fs from "fs";
import path from "path";

const TOKEN_FILE = path.join(process.cwd(), ".tokens.json");

export interface StoredTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // unix seconds
}

export function saveTokens(tokens: StoredTokens) {
  fs.writeFileSync(TOKEN_FILE, JSON.stringify(tokens, null, 2));
}

export function loadTokens(): StoredTokens | null {
  try {
    return JSON.parse(fs.readFileSync(TOKEN_FILE, "utf-8"));
  } catch {
    return null;
  }
}
