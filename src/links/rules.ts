import type { AutoOpenMode } from '../settings/schema';
import { BOOK_PATH_REGEX } from './url';

/** The subset of a declarativeNetRequest rule that this extension writes. */
export interface RedirectRule {
  id: number;
  priority: number;
  action: { type: 'redirect'; redirect: { regexSubstitution: string } };
  condition: { regexFilter: string; resourceTypes: ['main_frame']; requestDomains?: string[] };
}

export const FIRST_RULE_ID = 1000;

/** All sites, as site-access patterns (SPEC 15.5 "On all sites"). */
export const ALL_SITES = ['http://*/*', 'https://*/*'] as const;

export interface RuleInput {
  mode: AutoOpenMode;
  /** Sites with automatic opening that have site access (`https://host/*`). */
  sites: string[];
  /** True when the extension has site access for all sites. */
  allSitesGranted: boolean;
  /** The reader page address, for example `chrome-extension://<id>/reader.html`. */
  readerUrl: string;
  /** Also redirect `file://` book links (Chromium with file access on). */
  includeFile: boolean;
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * The redirect rules for automatic opening (SPEC 15.5): a main-frame navigation to a book link goes to
 * the open route of the reader. Rules exist only for sites that have site access. Pure function.
 */
export function buildRules(input: RuleInput): RedirectRule[] {
  const substitution = `${input.readerUrl}#/open?url=\\0`;
  const rule = (index: number, regexFilter: string, requestDomains?: string[]): RedirectRule => ({
    id: FIRST_RULE_ID + index,
    priority: 1,
    action: { type: 'redirect', redirect: { regexSubstitution: substitution } },
    condition: {
      regexFilter,
      resourceTypes: ['main_frame'],
      ...(requestDomains ? { requestDomains } : {}),
    },
  });
  if (input.mode === 'off') return [];
  if (input.mode === 'all') {
    if (!input.allSitesGranted) return [];
    const rules = [rule(0, `^https?://[^/?#]+/[^?#]*${BOOK_PATH_REGEX}`)];
    if (input.includeFile) rules.push(rule(1, `^file:///[^?#]*${BOOK_PATH_REGEX}`));
    return rules;
  }
  return input.sites.flatMap((site, index) => {
    const match = /^(https?):\/\/([^/*]+)\/\*$/.exec(site);
    if (!match?.[1] || !match[2]) return [];
    return [rule(index, `^${match[1]}://${escapeRegex(match[2])}(:[0-9]+)?/[^?#]*${BOOK_PATH_REGEX}`, [match[2]])];
  });
}
