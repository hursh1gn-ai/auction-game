import { createContext } from 'react';

/** Where an open room writes its own name and state: the page header, above the main part. */
export const HeaderSlot = createContext<HTMLElement | null>(null);
