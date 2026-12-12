# Security Policy

## Supported versions

Fixes land on `main` and deploy to staging. Version tags trigger deployment to [production](https://terminal.bli.net). We maintain the current release only.

## Reporting a vulnerability

Please **don't open a public issue** for security problems.

- Use GitHub's [private vulnerability reporting](https://github.com/brandtam/terminal-bli-net/security/advisories/new) (Security tab → Report a vulnerability), or
- Email **brandt@bli.dev** with details.

Include the affected site and the version shown in About Terminal. Redact tokens, private messages and backup contents. Include what you found, how to reproduce it, and the impact you think it has. I'll acknowledge the report and follow up with a fix or an explanation.

## Scope

Most relevant to this project:

- The chat API route (`src/routes/api/chat/`) and the email reminder Worker (`workers/reminder-agent/`) — anything touching server-side LLM calls, spend limits, or stored secrets.
- Dialer login credentials, socket tickets, moderation and upload access.
- Terminal HD backup handling, including unintended disclosure of credentials.
- Client-side injection via rendered Markdown or bot output.
- Auth/abuse paths that could run up API spend on the live site.

Out of scope: the parody/IP framing of the bundled content (that's a content decision, not a vulnerability), and findings that require a compromised user device or browser.
