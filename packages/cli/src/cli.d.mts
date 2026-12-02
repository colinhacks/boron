export declare const CLI_VERSION: string;
export declare const DEFAULT_BASE_URL: string;
export declare function formatHelp(): string;
export declare function autoColumns(content: string): number;
export declare function encodeContentSync(text: string): string;
export declare function decodeContentSync(encoded: string): string | null;
export declare function parseBoronUrl(raw: string): {
  valid: boolean;
  origin?: string;
  encodedContent?: string | null;
  rawText?: string | null;
  format?: string;
  scale?: string;
  baseParams?: URLSearchParams;
} | null;
export declare function buildLocalShareUrl(
  origin: string,
  content: string,
  styleParams: URLSearchParams,
  preEncodedContent?: string,
): string;
export declare function buildRenderGetUrl(
  origin: string,
  content: string,
  styleParams: URLSearchParams,
  format: string,
  scale?: string,
  preEncodedContent?: string,
): string;
export declare function runCli(argv: string[], io?: Record<string, unknown>): Promise<number>;
