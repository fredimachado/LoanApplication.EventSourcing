// The site's page structure, shared by every language. Each language gives its own text for the group keys and page
// paths below (see locales/), and keeps its pages in a folder with the same paths: /guide/key-ideas in English is
// /pt-BR/guide/key-ideas in Brazilian Portuguese.
//
// The order is the reading order for a newcomer. Each group goes one level deeper than the one before it.

export interface PageNode {
  path: string
  // Child pages, shown folded under this one in the sidebar.
  pages?: PageNode[]
  // false: the page is only on the website, and the PDF books leave it out (docs/book/build.ts). Their links to it go
  // to the website.
  book?: false
}

export interface GroupNode {
  key: string
  // Whether the group starts folded in the sidebar. Absent: the group cannot be folded.
  collapsed?: boolean
  // The group also appears in the top menu, linking to this page.
  nav?: { link: string; activeMatch: string }
  pages: PageNode[]
}

export const structure = [
  {
    key: 'start',
    nav: { link: '/guide/what-is-it', activeMatch: '/guide/' },
    pages: [
      { path: '/guide/what-is-it' },
      { path: '/guide/big-picture' },
      { path: '/guide/follow-an-application' },
      { path: '/guide/key-ideas' },
    ],
  },
  {
    key: 'run',
    nav: { link: '/run/prerequisites', activeMatch: '/run/' },
    pages: [
      { path: '/run/prerequisites' },
      { path: '/run/aspire' },
      { path: '/run/try-it' },
      { path: '/run/look-inside' },
      { path: '/run/break-it' },
      { path: '/run/kedgr' },
    ],
  },
  {
    key: 'concepts',
    collapsed: false,
    nav: { link: '/concepts/event-sourcing', activeMatch: '/concepts/' },
    pages: [
      { path: '/concepts/event-sourcing' },
      { path: '/concepts/streams' },
      { path: '/concepts/storing-events' },
      { path: '/concepts/event-driven-services' },
      { path: '/concepts/persistent-subscriptions' },
      { path: '/concepts/catch-up-subscriptions' },
      { path: '/concepts/read-models' },
      { path: '/concepts/concurrency' },
      { path: '/concepts/delivery' },
      { path: '/concepts/consistency' },
      { path: '/concepts/business-rules' },
      { path: '/concepts/http-apis' },
      { path: '/concepts/real-time' },
      { path: '/concepts/observability' },
    ],
  },
  {
    key: 'services',
    collapsed: false,
    nav: { link: '/services/automated-applicants', activeMatch: '/services/' },
    pages: [
      { path: '/services/automated-applicants' },
      { path: '/services/credit-check' },
      { path: '/services/decision-engine' },
      {
        path: '/services/underwriting/',
        pages: [
          { path: '/services/underwriting/read-model' },
          { path: '/services/underwriting/manual-decision' },
          { path: '/services/underwriting/applications-page' },
          { path: '/services/underwriting/flow-page' },
        ],
      },
      { path: '/services/apphost' },
    ],
  },
  {
    key: 'operations',
    collapsed: true,
    pages: [
      { path: '/operations/failures' },
      { path: '/operations/parked-events' },
      { path: '/operations/reset' },
      { path: '/operations/troubleshooting' },
    ],
  },
  {
    key: 'beyond',
    collapsed: true,
    pages: [
      { path: '/beyond/changing-events' },
      { path: '/beyond/real-credit-checks' },
      { path: '/beyond/scaling' },
      { path: '/beyond/deadlines' },
      { path: '/beyond/message-brokers' },
      { path: '/beyond/monitoring' },
      { path: '/beyond/backup' },
      { path: '/beyond/security' },
      { path: '/beyond/personal-data' },
    ],
  },
  {
    key: 'reference',
    collapsed: true,
    nav: { link: '/reference/glossary', activeMatch: '/reference/' },
    pages: [
      { path: '/reference/events' },
      { path: '/reference/http-api' },
      { path: '/reference/configuration' },
      { path: '/reference/ports' },
      { path: '/reference/project-map' },
      { path: '/reference/tech-stack' },
      { path: '/reference/glossary' },
    ],
  },
  {
    key: 'contributing',
    collapsed: true,
    pages: [
      { path: '/contributing/checks' },
      { path: '/contributing/add-an-event' },
      { path: '/contributing/docs', book: false },
      { path: '/contributing/translations', book: false },
    ],
  },
] satisfies GroupNode[]
