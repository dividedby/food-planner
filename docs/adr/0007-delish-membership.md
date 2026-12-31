# 7. Delish: links and saving one at a time

Date: 2026-12-31
Status: Accepted.

## Context

Delish limits how many recipes a non-member can read, so a server can't simply fetch them the way it can for other sites. Its terms haven't been reviewed for this app yet.

## Decision

In v1:

1. **Link:** title, link, category and a quick ingredient list. Opens on Delish.
2. **Save one at a time:** a browser bookmark or an iPhone shortcut hands over the page the signed-in member is viewing. Code reads it; the page isn't sent to Claude. When drafting, Claude sees only the title, category, times and ingredients, never the steps. Hands-on time comes from the page's prep time.
3. **PDF:** a page the member prints to PDF can be added like any other PDF, and Claude reads it like any other PDF.

Storing a signed-in session on the server isn't in v1 and waits for the terms to be read.

## Consequences

- The server never signs in to Delish or fetches a member page.
- If a save fails, fall back to the link or a PDF. No working around a block.
- The bookmark opens Picnic in the same browser, so it uses that browser's Access sign-in. A shortcut has to do the same, not post directly.
- Reading the terms may change 2 and 3.
