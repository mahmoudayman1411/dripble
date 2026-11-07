import { IMetadata } from "@/interfaces/IMetadata";

export interface ResponseType <T> {
  results: number;
  metadata: IMetadata;
  data: T[];
}