import { createContext } from 'react';
import type { queryMarkdownVideoCovers } from '../application/markdownVideoCover';

type Candidate = ReturnType<typeof queryMarkdownVideoCovers>['images'][number];
export type ResolveVideoCover = (offset: number, sessionId: string, version: number) => {
  images: readonly Candidate[];
  apply(posterId: string | null, signal: AbortSignal): Promise<void>;
};
export const VideoCoverEditing = createContext<{ has(offset: number): boolean; open(offset: number): ReturnType<ResolveVideoCover> } | null>(null);
