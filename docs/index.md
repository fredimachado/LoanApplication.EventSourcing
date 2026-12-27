---
layout: home

hero:
  name: Loan Application
  text: Learn event sourcing by following a loan application
  tagline: A small loan desk built with .NET. Every application gets a credit score and a decision, and every step is stored as an event that nobody erases or replaces.
  image:
    src: /logo.svg
    alt: Loan Application logo, a sheet of paper with a check mark
  actions:
    - theme: brand
      text: Start here
      link: /guide/what-is-it
    - theme: alt
      text: Run it on your machine
      link: /run/prerequisites
    - theme: alt
      text: View on GitHub
      link: https://github.com/fredimachado/LoanApplication.EventSourcing

features:
  - title: 1. Start here
    details: What the sample is, the four programs it is made of, and one application followed from request to decision. No code yet.
    link: /guide/what-is-it
    linkText: Read the overview
  - title: 2. Run it
    details: Install the tools, start everything with one command, submit an application and decide one yourself.
    link: /run/prerequisites
    linkText: Get it running
  - title: 3. Learn the ideas
    details: Event sourcing, streams, subscriptions, read models and conflicts, each explained from zero and then shown in the sample's code.
    link: /concepts/event-sourcing
    linkText: Read the concepts
  - title: 4. Go deep into each service
    details: Automated Applicants, Credit Check, Decision Engine and the Underwriting web app, step by step, with links to the source.
    link: /services/automated-applicants
    linkText: Explore the services
  - title: When things go wrong
    details: What happens when a worker or KurrentDB stops, what a parked event is, and how to start again with empty data.
    link: /operations/failures
    linkText: Read about failures
  - title: Reference
    details: Every event, endpoint, setting and port, the folder map and a glossary of the terms on this site.
    link: /reference/glossary
    linkText: Open the reference
---

## How this site is organized

The site goes from simple to detailed. You can stop at any level.

1. **Start here** explains what the sample does in everyday words. If you only read four pages, read these.
2. **Run it** gets the loan desk running on your computer, so you can try each idea as you read about it.
3. **Concepts** teaches one idea per page. Each page starts with the idea in general, then shows how the sample uses it.
4. **The services** and **Reference** describe the real code: every program, event, endpoint and setting.
5. **When things go wrong** shows what the sample does when a part fails and how you recover.
6. **Beyond this sample** covers what the sample leaves out and a real system needs, from changing events safely to
   backups and personal data. **Contributing** shows how to run the checks and change the sample or this site.

Words you may not know are linked the first time a page uses them. The [glossary](/reference/glossary) collects all of
them in one place.

Some diagrams are wider than the page and shrink to fit. Click one to see it full size, and click again or press
Escape to close it.

## Read it as a book

The pages of this site are also in a PDF book, laid out for reading from start to end, with a contents list, page
numbers and links between chapters. Download the latest version:

- [Loan Application, in English (PDF)](https://github.com/fredimachado/LoanApplication.EventSourcing/releases/latest/download/LoanApplication-en.pdf)
- [Loan Application, in Brazilian Portuguese (PDF)](https://github.com/fredimachado/LoanApplication.EventSourcing/releases/latest/download/LoanApplication-pt-BR.pdf)

The site is always the newest. The book is published from it now and then, and its copyright page says which version
you have.

## Every application on one page

![The Applications page of the Underwriting web app: four summary tiles, status filters, and a list of applications with their amounts, credit scores, statuses and decisions](/images/applications.png)

This is the sample's web app. It keeps no table of applications in a database. It reads the stored events and works out
the list from them. [Follow one application](/guide/follow-an-application) shows how a row gets there.
