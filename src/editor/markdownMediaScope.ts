import { createContext } from 'react';

/** The source pane and inline editing mode never expose an active player. */
export const MarkdownMediaScope = createContext(false);
