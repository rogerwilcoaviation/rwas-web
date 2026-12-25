import {
  BroadsheetLayout,
  Dateline,
  Masthead,
  BroadsheetNav,
  CredentialsBar,
  BulletinBar,
  BroadsheetFooter,
  Specimen,
} from '@/components/shared/broadsheet';
import LiveStatusBoard from '@/components/shared/LiveStatusBoard';

export const metadata = {
  title: { absolute: 'System Status | Roger Wilco Aviation Services' },
  description:
    'Live read-only service checks and manual status notes for Roger Wilco Aviation Services, Aviation Exchange, Captain Jerry, Shopify checkout, and quote requests.',
  alternates: { canonical: 'https://www.rogerwilcoaviation.com/status' },
  robots: { index: false, follow: true },
};

const LAST_MANUAL_REVIEW = 'December 24, 2026';

export default function StatusPage() {
  return (
    <BroadsheetLayout>
      <Dateline />
      <Masthead />
      <BroadsheetNav activeHref="/status" />
      <CredentialsBar />
      <BulletinBar />

      <main id="main-content" tabIndex={-1} className="bs-stage">
        {/* ── HERO HEADLINE ─────────────────────────────────────────── */}
        <section className="hero-headline-group" aria-labelledby="status-hero">
          <span className="bs-kicker">Operations</span>
          <span className="bs-script-accent">
            &mdash; wheels-up status board &mdash;
          </span>
          <h1 id="status-hero" className="bs-headline bs-headline--hero">
            System Status
          </h1>
          <p className="bs-subhead">
            Live read-only reachability checks paired with dated manual review
            notes for every public service we run.
          </p>
          <div className="bs-byline">
            Last manually reviewed {LAST_MANUAL_REVIEW}
          </div>
        </section>

        {/* ── SYSTEMS ───────────────────────────────────────────────── */}
        <Specimen variant="hero" as="section">
          <span className="bs-kicker">Services</span>
          <h2 className="bs-headline bs-headline--section">Current status</h2>
          <hr className="section-rule" />
          <LiveStatusBoard manualReviewDate={LAST_MANUAL_REVIEW} />
        </Specimen>

        {/* ── INCIDENT REPORTING ────────────────────────────────────── */}
        <Specimen variant="flat" as="section">
          <span className="bs-kicker">Incidents</span>
          <h2 className="bs-headline bs-headline--section">
            Something not working?
          </h2>
          <hr className="section-rule" />
          <div className="bs-body">
            <p>
              If a page is broken, checkout is stuck, or the marketplace is
              throwing errors, we want to know immediately. Email{' '}
              <a href="mailto:avionics@rwas.team">avionics@rwas.team</a> or call{' '}
              <a href="tel:+16052998178">(605) 299-8178</a> during business
              hours. Screenshots and the URL you were on help us find the
              problem faster.
            </p>
            <p>
              For <strong>AOG-grade</strong> issues that need a human in the
              hangar &mdash; not a web-form problem &mdash; call the same number
              and ask for Dispatch.
            </p>
          </div>
        </Specimen>

        {/* ── SCHEDULED WINDOWS ─────────────────────────────────────── */}
        <Specimen variant="flat" as="section">
          <span className="bs-kicker">Maintenance Windows</span>
          <h2 className="bs-headline bs-headline--section">Planned work</h2>
          <hr className="section-rule" />
          <div className="bs-body">
            <p>
              Site deploys are done continuously and are generally invisible to
              visitors. When we need a scheduled maintenance window for the
              listings API or Captain Jerry backend, we post a note in the
              BULLETIN bar at the top of the site and announce it in advance by
              email to sellers who have active listings.
            </p>
          </div>
        </Specimen>
      </main>

      <BroadsheetFooter />
    </BroadsheetLayout>
  );
}
