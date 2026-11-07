export type AtlasSrvRecord = {
  priority: number;
  weight: number;
  port: number;
  target: string;
};

export function initializeLocalMongoUri(uri: string): Promise<string>;
export function resolveAtlasSrvRecordsOverHttps(clusterHost: string): Promise<{
  records: AtlasSrvRecord[];
  txtOptions: URLSearchParams;
}>;
