export interface BoardPolicy { linkOrigins: string[]; imageOrigins: string[] }
export function validateManifest(m: unknown, policy: BoardPolicy): { ok: boolean; app: string | null; tiles: { id: string; show: boolean }[]; errors: { id: string | null; message: string }[] };
