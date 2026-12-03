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
import { PanelPlannerLaunchFrame } from '@/components/shared/PanelPlannerLaunchFrame';
import { genPageMetadata } from '@/app/seo';

const PANEL_PLANNER_URL = 'https://panelplanner.rwas.team/customer';

export const metadata = genPageMetadata({
  title: 'Aircraft Panel Planner & Garmin Panel Builder | RWAS',
  description:
    'Design your aircraft instrument panel online with the free RWAS Garmin Panel Planner. Place G500 TXi, G3X, GTN Xi & GI 275 avionics, then submit for quote.',
  image:
    'https://www.rogerwilcoaviation.com/images/blog/panel-planner-r182-concept-tool.jpg',
  canonical: 'https://www.rogerwilcoaviation.com/panel-planner',
});

export default function PanelPlannerPage() {
  return (
    <BroadsheetLayout>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@graph': [
              {
                '@type': 'BreadcrumbList',
                '@id': 'https://www.rogerwilcoaviation.com/panel-planner#breadcrumb',
                itemListElement: [
                  {
                    '@type': 'ListItem',
                    position: 1,
                    name: 'Home',
                    item: 'https://www.rogerwilcoaviation.com/',
                  },
                  {
                    '@type': 'ListItem',
                    position: 2,
                    name: 'Panel Planner',
                    item: 'https://www.rogerwilcoaviation.com/panel-planner',
                  },
                ],
              },
              {
                '@type': 'WebApplication',
                '@id': 'https://www.rogerwilcoaviation.com/panel-planner#app',
                name: 'RWAS Garmin Panel Planner',
                url: 'https://www.rogerwilcoaviation.com/panel-planner',
                applicationCategory: 'DesignApplication',
                operatingSystem: 'Web browser (desktop, tablet, mobile)',
                browserRequirements:
                  'Requires JavaScript. Works in any modern browser.',
                description:
                  'A free web tool from Roger Wilco Aviation Services for sketching a Garmin avionics panel concept. Choose an aircraft panel outline, place Garmin equipment such as G500 TXi, G3X Touch, GTN, GFC, GMA, GTX, and GI 275, preview panel finishes, and submit the concept to RWAS for review.',
                offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
                provider: {
                  '@id': 'https://www.rogerwilcoaviation.com#organization',
                },
                featureList: [
                  'Choose an aircraft panel outline',
                  'Place Garmin avionics equipment',
                  'Preview panel finish options',
                  'Submit a concept to RWAS for review',
                ],
              },
              {
                '@type': 'HowTo',
                '@id': 'https://www.rogerwilcoaviation.com/panel-planner#howto',
                name: 'How to plan a Garmin avionics panel with the RWAS Panel Planner',
                description:
                  'Use the RWAS customer Panel Planner to rough out a Garmin panel concept and send it to the shop for a reviewed proposal.',
                totalTime: 'PT15M',
                step: [
                  {
                    '@type': 'HowToStep',
                    position: 1,
                    name: 'Choose an aircraft panel',
                    text: 'Start with an available panel outline, such as the measured Cessna R182 template.',
                  },
                  {
                    '@type': 'HowToStep',
                    position: 2,
                    name: 'Place Garmin equipment',
                    text: 'Search and position common avionics including G500 TXi, G3X Touch, GTN, GFC, GMA, GTX, and GI 275.',
                  },
                  {
                    '@type': 'HowToStep',
                    position: 3,
                    name: 'Preview finish ideas',
                    text: 'Try satin, carbon fiber, wood grain, brushed aluminum, or a custom color for UV-print concepts.',
                  },
                  {
                    '@type': 'HowToStep',
                    position: 4,
                    name: 'Submit to RWAS',
                    text: 'Send the sketch and notes directly into the RWAS review queue for engineering, eligibility, and quote review.',
                  },
                ],
              },
            ],
          }),
        }}
      />
      <Dateline />
      <Masthead />
      <BroadsheetNav activeHref="/panel-planner" />
      <CredentialsBar />
      <BulletinBar />

      <main id="main-content" tabIndex={-1} className="bs-stage">
        <section
          className="hero-headline-group"
          aria-labelledby="panel-planner-hero"
        >
          <p className="bs-script-accent">
            &mdash; public concept tool &mdash;
          </p>
          <h1 id="panel-planner-hero" className="bs-headline bs-headline--hero">
            Build your dream Garmin panel before the first screw turns.
          </h1>
          <p className="bs-subhead">
            Use the RWAS customer Panel Planner to choose an aircraft panel,
            place avionics, preview finish ideas such as carbon fiber or brushed
            aluminum, and send the concept to our shop for review.
          </p>
        </section>

        <PanelPlannerLaunchFrame />

        <div className="bs-hero" style={{ marginTop: '28px' }}>
          <Specimen variant="hero" as="section">
            <span className="bs-kicker">Start Here</span>
            <h2 className="bs-headline bs-headline--section">
              Customer Panel Planner
            </h2>
            <hr className="section-rule" />
            <div className="bs-body">
              <p className="bs-drop">
                The planner is made for owners to sketch the idea: avionics,
                layout, panel finish, and wish-list notes. RWAS then turns that
                sketch into a reviewed proposal with the real engineering,
                eligibility, clearances, structure, electrical load,
                fabrication, and quote work behind it.
              </p>
              <p>
                It works on phones and tablets, so you can rough out the panel
                while you are standing next to the airplane, drinking hangar
                coffee, or making questionable life choices near a parts
                catalog.
              </p>
            </div>
            <div className="bs-cta-row panel-planner-cta-row">
              <a
                href={PANEL_PLANNER_URL}
                className="bs-cta-primary"
                target="_blank"
                rel="noopener noreferrer"
              >
                Open Panel Planner
              </a>
              <a
                href="/contact?reason=quote&source=panel-planner-page"
                className="bs-cta-secondary"
              >
                Ask RWAS First
              </a>
              <a
                href="/axis-system-planner?source=panel-layout-cross-link"
                className="bs-cta-secondary"
              >
                Open AXIS System Builder
              </a>
            </div>
            <p className="panel-planner-note">
              Concept only &mdash; not approved for fabrication or installation
              until RWAS reviews it.
            </p>
          </Specimen>

          <Specimen variant="flat" as="aside" className="panel-planner-brief">
            <span className="bs-kicker">What You Can Do</span>
            <hr className="section-rule" />
            <ul className="bs-svc-list">
              <li className="bs-svc">
                <p className="bs-svc-name">Choose an aircraft panel</p>
                <p className="bs-svc-desc">
                  Start with an available panel outline such as the measured
                  Cessna R182 template.
                </p>
              </li>
              <li className="bs-svc">
                <p className="bs-svc-name">Place Garmin equipment</p>
                <p className="bs-svc-desc">
                  Search common avionics including G500 TXi, G3X Touch, GTN,
                  GFC, GMA, GTX, GI 275, and more.
                </p>
              </li>
              <li className="bs-svc">
                <p className="bs-svc-name">Preview finish ideas</p>
                <p className="bs-svc-desc">
                  Try satin, carbon fiber, wood grain, brushed aluminum, or a
                  custom color for UV-print concepts.
                </p>
              </li>
              <li className="bs-svc">
                <p className="bs-svc-name">Submit to RWAS</p>
                <p className="bs-svc-desc">
                  Send the sketch and notes directly into the RWAS review queue.
                </p>
              </li>
            </ul>
          </Specimen>
        </div>

        <Specimen
          variant="flat"
          as="section"
          className="panel-planner-disclaimer"
        >
          <span className="bs-kicker">Important Fine Print</span>
          <p>
            Customer concepts are planning sketches. RWAS must review
            airworthiness, STC/AML eligibility, instrument clearances,
            electrical load, structure, fabrication, placards, finish process,
            and final quote before any aircraft work begins.
          </p>
        </Specimen>
      </main>

      <BroadsheetFooter />
    </BroadsheetLayout>
  );
}
