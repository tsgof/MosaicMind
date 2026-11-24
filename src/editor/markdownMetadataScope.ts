import { createContext } from 'react';
import type { queryMarkdownMetadata } from '../application/markdownMetadataEdit';

export type ResolveMetadataEdit = (raw: string, sessionId: string, version: number) => {
  fields: ReturnType<typeof queryMarkdownMetadata>;
  apply(key: string, value: string): void;
};
export type BeginMetadataEdit = (raw: string) => ReturnType<ResolveMetadataEdit>;
export const MarkdownMetadataScope = createContext<{ begin: BeginMetadataEdit | null } | null>(null);
