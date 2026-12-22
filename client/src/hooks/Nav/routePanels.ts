import type { NavLink } from '~/common';

const AGENTS_ROUTE = /^\/agents(\/|$)/;

export function getPanelPath(id: string): string {
  if (id === 'conversations') {
    return '/c/new';
  }
  if (/^ai-(configuration|prompts|datasets|access|testing)$/.test(id)) {
    return `/ai/${id.slice(3)}`;
  }
  return `/control/${encodeURIComponent(id)}`;
}

/**
 * The sidebar's selected panel outlives navigation, so memories opened in a chat would otherwise
 * stay beside the agents list. Memories belong to the chat context. The selection itself is left
 * alone, which reopens the panel on the way back to the chat.
 */
export function getRoutePanelLinks(pathname: string, links: NavLink[]): NavLink[] {
  return AGENTS_ROUTE.test(pathname) ? links.filter((link) => link.id !== 'memories') : links;
}
