import { createContext } from 'react';

// External Markdown windows may not host the workbench settings surface.
export const WorkbenchSettingsNavigation = createContext<(() => void) | null>(null);
