export declare const CLI_VERSION: string;
export declare const DEFAULT_BASE_URL: string;
export declare function formatHelp(): string;
export declare function autoColumns(content: string): number;
export declare function encodeContentSync(text: string): string;
export declare function buildLocalShareUrl(origin: string, content: string, styleParams: URLSearchParams): string;
export declare function buildRenderGetUrl(
  origin: string,
  content: string,
  styleParams: URLSearchParams,
  format: string,
  scale?: string,
): string;
export declare function runCli(argv: string[], io?: Record<string, unknown>): Promise<number>;
