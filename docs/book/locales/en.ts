import type { BookLocale } from './types.ts'

export default {
  site: 'root',
  file: 'en',
  lang: 'en',

  title: 'Loan Application',
  subtitle: 'Learn event sourcing by following a loan application',
  author: 'Fredi Machado',
  coverCredit: 'and Claude, who did most of the typing',
  description:
    'A small loan desk built with .NET. Every application is a list of events in KurrentDB, and each step it takes ' +
    'shows one idea behind event sourcing.',
  keywords: ['event sourcing', 'KurrentDB', 'EventStoreDB', '.NET', 'Aspire', 'subscriptions', 'read models', 'SignalR'],
  thanks: `
<p>I want to thank my wife Mariana, the love of my life, for always being on my side in the best and worst times,
even when I prioritized my career and couldn't give her all the attention and support she needed.</p>
<p>Isabella (16) and Rafaella (11), I love you both so much. You are the reason your mom and I work so hard and try
our best to give you the best education and guide you to be the best versions of yourselves.</p>`,
  aboutAuthor: {
    title: 'About the author',
    html: `
<p>Fredi Machado is a software engineer in Queensland, Australia. Husband, father, electronics geek and guitarist,
Fredi is fascinated by technology and astronomy.</p>
<p>Loan Application is where Fredi strips event sourcing down to four small programs and one event store, and this book
follows the events through them.</p>
<p>Website: <a href="https://fredimachado.com">fredimachado.com</a><br>
GitHub: <a href="https://github.com/fredimachado">github.com/fredimachado</a></p>`,
  },
  backCover: {
    heading: 'Follow one loan application, event by event.',
    html: `
<p>Loan Application is a small loan desk built with .NET. A request comes in, a credit check gives it a score, and it is
approved, denied or passed to a person. Nothing is ever overwritten: each step adds one event to the application's
history in KurrentDB, and this book shows how four small programs work from that history alone.</p>
<ul>
<li>Event sourcing from zero: streams, revisions and replay</li>
<li>Persistent and catch-up subscriptions, and when to use each</li>
<li>Screens built from events, and updated live</li>
<li>Two people deciding at once, repeated events, and parts that fail</li>
</ul>
<p>Every chapter starts with the idea in everyday words, then shows the code. Read as far as you need.</p>`,
  },

  words: {
    cover: 'Cover',
    contents: 'Contents',
    part: 'Part',
    chapter: 'Chapter',
    figure: 'Figure',
    version: 'Version',
    edition: (version, date) => `Version ${version}, published ${date}`,
    builtFrom: (commit, dirty) =>
      dirty ? `Built from commit ${commit}, with changes not yet committed.` : `Built from commit ${commit}.`,
    animated: 'This figure moves on the website. Watch it at',
  },

  colophon: [
    'This book is the Loan Application documentation website in book form. Both are made from the same pages, so they say the same ' +
      'thing. The website is always the newest: {site}.',
    'The code it describes, and the source of this book, are on GitHub: {repo}. Found a mistake? Open an issue there.',
    'Some figures are animations on the website. The book shows one moment of each and links to the page that plays it.',
  ],

  preface: {
    title: 'About this book',
    html: `
<p>Loan Application is a small loan desk built with .NET. A request comes in, a credit check gives it a score, and it is
approved, denied or passed to a person. Each step is stored as an event in KurrentDB, and nothing is ever overwritten.
The whole sample is four small programs, so you can hold all of it in your head while you learn what event sourcing
changes. This book follows the applications through the code.</p>

<h2>How this book is organized</h2>
<p>The book goes from simple to detailed. You can stop at any level.</p>
<ol>
<li><strong>Start here</strong> explains what the sample does in everyday words. If you only read four chapters, read
these.</li>
<li><strong>Run it</strong> gets the loan desk running on your computer, so you can try each idea as you read about it.
It has exercises that break the sample on purpose, and ends with a deploy to a server.</li>
<li><strong>Concepts</strong> teaches one idea per chapter. Each chapter starts with the idea in general, then shows how
the sample uses it.</li>
<li><strong>The services</strong> and <strong>Reference</strong> describe the real code: every program, event, endpoint
and setting.</li>
<li><strong>When things go wrong</strong> shows what happens when a part fails and how you recover.</li>
<li><strong>Beyond this sample</strong> covers what the sample leaves out and a real system needs: changing events,
calling a credit bureau, load, deadlines, monitoring, backups, security and personal data.</li>
<li><strong>Contributing</strong> shows how to run the checks and walks through adding an event.</li>
</ol>

<h2>Reading it</h2>
<p>Words you may not know are linked the first time a chapter uses them, and the glossary in the Reference part
collects them. Links to other chapters take you there, and the “Go deeper” notes at the end of a section give the page
they point to. Links to the source code open it on GitHub.</p>
<p>The book has the same text as the documentation website and is laid out for reading from start to end. Where the website shows an
animation, the book shows one moment of it and gives the address of the page that plays it.</p>
<p>The website is at {site}.</p>
<p>NCafe, a larger project by the same author, has a book like this one. It adds message queues, several services with
their own data, and the outbox: <a href="https://fredimachado.github.io/NCafe/">fredimachado.github.io/NCafe</a>.</p>
`,
  },

  parts: {
    start: 
      'What the sample does, the pieces it is made of, and one application followed from the request to the ' +
      'decision. No code yet.',
    run: 'Install the tools, start everything with one command, then submit an application and watch it move.',
    concepts: 
      'Event sourcing, streams, subscriptions, read models and conflicts, each explained from zero and then ' +
      'shown in the code.',
    services: 
      'Automated Applicants, Credit Check, Decision Engine and the Underwriting web app, step by step, with ' +
      'links to the source.',
    operations: 
      'What happens when KurrentDB or a worker stops, what parked events are, and how to start again with no ' +
      'data.',
    beyond: 
      'What a real system adds that this sample leaves out: changing events, calling a credit bureau, load, ' +
      'deadlines, monitoring, backups, security and personal data.',
    reference: 'Events, endpoints, settings, ports, the folder map and a glossary of the terms in this book.',
    contributing: 'How to run the checks, and a worked example that adds a new event.',
  },
} satisfies BookLocale
