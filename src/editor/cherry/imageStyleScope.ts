import { createContext } from 'react';

export const ImageStyleScope = createContext<((offset: number, trigger: HTMLButtonElement) => void) | null>(null);
