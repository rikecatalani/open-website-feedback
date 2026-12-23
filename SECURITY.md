# Security

## Report a problem

Please report security problems privately, not in a public issue. On this repository's page, open **Security**, then **Report a vulnerability**. Only the maintainer sees the report.

Helpful things to include: what someone could do with the problem, the steps to reproduce it, and whether the service runs on Vercel or on your own server. Leave out real comments, passcodes and tokens.

This is a free project looked after by one person, so there's no guaranteed response time and no bounty.

## Supported versions

Only the newest version on `main` gets security fixes. You run your own copy, so update it to get them.

## What to expect from the tool

These are how it's designed, not vulnerabilities:

- **Without a passcode, comments aren't private.** Anyone who can open the page can read and write comments, and move, resolve or reopen them. The allowed addresses stop other websites from using your project in a browser, but a program outside a browser can pretend to be an allowed address.
- **The project key (`pk_…`) is public.** It only says which project a page belongs to.
- **Names aren't verified.** Reviewers type their own name.
- **With a passcode, everyone who has it shares the same access.** Changing a project's passcode ends the sessions made with the old one.
- **Rate limits on Vercel are weaker without Firewall rules,** because each running instance counts on its own. The README lists the rules to add.

Ways around the passcode, reading another project's comments or pictures, running code through a comment, or getting at the store's token or the session secret are all vulnerabilities. Please report them.
