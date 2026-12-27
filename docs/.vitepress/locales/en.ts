import type { Locale } from './types'

export default {
  label: 'English',
  flag: '/flags/us.svg',
  lang: 'en',
  description: 'Learn event sourcing in .NET by following loan applications through KurrentDB.',

  groups: {
    start: 'Start here',
    run: 'Run it',
    concepts: 'Concepts',
    services: 'The services',
    operations: 'When things go wrong',
    beyond: 'Beyond this sample',
    reference: 'Reference',
    contributing: 'Contributing',
  },

  pages: {
    '/guide/what-is-it': 'What is this sample?',
    '/guide/big-picture': 'The big picture',
    '/guide/follow-an-application': 'Follow one application',
    '/guide/key-ideas': 'The ideas in plain words',

    '/run/prerequisites': 'What to install',
    '/run/aspire': 'Run with Aspire',
    '/run/try-it': 'Try it out',
    '/run/look-inside': 'Look inside',
    '/run/break-it': 'Break it yourself',
    '/run/kedgr': 'Deploy to a server',

    '/concepts/event-sourcing': 'Event sourcing',
    '/concepts/streams': 'Streams and event order',
    '/concepts/storing-events': 'How an event is stored',
    '/concepts/event-driven-services': 'Services that react to events',
    '/concepts/persistent-subscriptions': 'Persistent subscriptions',
    '/concepts/catch-up-subscriptions': 'Catch-up subscriptions',
    '/concepts/read-models': 'Read models and projections',
    '/concepts/concurrency': 'Versions and conflicts',
    '/concepts/delivery': 'Duplicates, retries and parking',
    '/concepts/consistency': 'Eventual consistency',
    '/concepts/business-rules': 'Rules as plain functions',
    '/concepts/http-apis': 'HTTP APIs',
    '/concepts/real-time': 'Live updates',
    '/concepts/observability': 'Observability',

    '/services/automated-applicants': 'Automated Applicants',
    '/services/credit-check': 'Credit Check',
    '/services/decision-engine': 'Decision Engine',
    '/services/underwriting/': 'Underwriting web app',
    '/services/underwriting/read-model': 'The list behind the page',
    '/services/underwriting/manual-decision': 'Manual decisions',
    '/services/underwriting/applications-page': 'The Applications page',
    '/services/underwriting/flow-page': 'The How it works page',
    '/services/apphost': 'AppHost and service defaults',

    '/operations/failures': 'What happens when a part fails',
    '/operations/parked-events': 'Parked events',
    '/operations/reset': 'Reset the data',
    '/operations/troubleshooting': 'Troubleshooting',

    '/beyond/changing-events': 'Changing events',
    '/beyond/real-credit-checks': 'Calling a real credit bureau',
    '/beyond/scaling': 'More load',
    '/beyond/deadlines': 'Applications nobody decides',
    '/beyond/message-brokers': 'When to add a message broker',
    '/beyond/monitoring': 'What to watch in production',
    '/beyond/backup': 'Backups and high availability',
    '/beyond/security': 'Security in a real system',
    '/beyond/personal-data': 'Personal data in an event log',

    '/reference/events': 'Events and streams',
    '/reference/http-api': 'HTTP API and hub',
    '/reference/configuration': 'Configuration',
    '/reference/ports': 'Ports and URLs',
    '/reference/project-map': 'Project map',
    '/reference/tech-stack': 'Tech stack',
    '/reference/glossary': 'Glossary',

    '/contributing/checks': 'Run the checks',
    '/contributing/add-an-event': 'Add a new event',
    '/contributing/docs': 'Edit this site',
    '/contributing/translations': 'Translate this site',
  },

  // VitePress's defaults are already in English; only the text this site changes is here.
  theme: {
    outline: { level: [2, 3], label: 'On this page' },
    footer: { message: 'Loan Application is sample code for learning. The people are fictional and the credit scores are random.' },
  },

  editLinkText: 'Suggest a change to this page',

  diagrams: {
    dialogLabel: 'Enlarged diagram',
    enlargeHint: 'Click to see it full size',
  },
} satisfies Locale
