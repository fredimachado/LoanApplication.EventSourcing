# Changelog of the Loan Application book

Every version of the PDF books, newest first. The Book workflow uses the section of a version as the notes of its
GitHub release, so each section starts with `## ` and the version, exactly as in `edition.json`.

## 1.1.0

Published 27 December 2026.

Loan applications no longer get stuck after a first start or a KurrentDB outage. The book describes how the services
do that now, in both languages.

- "Credit Check", "Decision Engine" and "Persistent subscriptions" explain the loop that both workers share. It
  creates the group from the start of the stream, subscribes again after a dropped connection, and acknowledges an
  event whose answer is already stored.
- "What happens when a part fails", "Break it yourself", "Parked events" and "Troubleshooting" no longer ask you to
  restart the workers after an outage. They show what the log says while a worker reconnects, and what still needs a
  person.
- "Manual decisions" and "HTTP API and hub" describe the 400 for a decision number that doesn't exist.
- "Personal data in an event log" and "Automated Applicants" say that the log holds only the event's id, not the
  applicant.
- "Run with Aspire" and "Ports and URLs" cover the `http` launch profile, which works now.
- The diagram of the three traces in "Observability" is large enough to read in the PDF.

## 1.0.0

Published 27 December 2026.

- The first edition, in English and Brazilian Portuguese, made from the pages of the documentation website.
