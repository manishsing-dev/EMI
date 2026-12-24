export interface SecretFinding {
  file: string;
  line: number;
  pattern: string;
}

export interface SecretPattern {
  name: string;
  re: RegExp;
}

export const SECRET_PATTERNS: SecretPattern[];
export function scanText(text: string, fileLabel?: string): SecretFinding[];
export function scanDirectories(dirs?: string[]): { scanned: number; findings: SecretFinding[] };
