import React from 'react';
import Link from 'next/link';
import StaffLoginMenu from './StaffLoginMenu';

export type BroadsheetFooterProps = {
  brand?: string;
  copyright?: string;
  showLocation?: boolean;
};

type PolicyLink = { href: string; label: string };

const DEFAULT_POLICIES: PolicyLink[] = [
  { href: '/locations/yankton', label: 'Yankton Location' },
  { href: '/terms', label: 'Terms' },
  { href: '/privacy', label: 'Privacy' },
  { href: '/cookies', label: 'Cookies' },
  { href: '/security', label: 'Security' },
  { href: '/status', label: 'Status' },
];

/**
 * BroadsheetFooter — ink-900 footer with gold double top rule.
 * Top row: compact site links + Staff Login dropdown (RWASSIWOS, Panel Planner, Wiring Planner, & Seller Review).
 * Bottom row: brand + copyright.
 */
export default function BroadsheetFooter({
  brand = 'Roger Wilco Aviation Services',
  copyright,
  showLocation = true,
}: BroadsheetFooterProps) {
  const visiblePolicies = DEFAULT_POLICIES.filter(
    (p) => showLocation || p.href !== '/locations/yankton',
  );
  return (
    <footer className="bs-footer">
      <nav className="bs-footer__policies" aria-label="Footer navigation">
        {visiblePolicies.map((p, i) => (
          <React.Fragment key={p.href}>
            {i > 0 && (
              <span className="bs-footer__sep" aria-hidden="true">
                ·
              </span>
            )}
            <Link href={p.href} className="bs-footer__policy-link">
              {p.label}
            </Link>
          </React.Fragment>
        ))}
        <span className="bs-footer__sep" aria-hidden="true">
          ·
        </span>
        <StaffLoginMenu />
      </nav>
      <div className="bs-footer__inner">
        <span className="bs-footer__brand">{brand}</span>
        <span className="bs-footer__copy">
          {copyright ??
            `\u00a9 ${new Date().getFullYear()} Roger Wilco Aviation Services${showLocation ? ' \u00b7 KYKN \u00b7 Yankton, SD' : ''}`}
        </span>
      </div>
    </footer>
  );
}
