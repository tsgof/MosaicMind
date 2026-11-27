import { createContext } from 'react';
export const ExternalVideoScope = createContext<{ key: string; current(): boolean } | null>(null);
