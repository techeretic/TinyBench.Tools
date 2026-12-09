# Security

TinyBench runs every tool in your browser, so a security bug here usually means one of these:
a tool sends data somewhere it shouldn't, a crafted file runs code in the page, or the site
loads something it shouldn't.

## Reporting a vulnerability

Please report it privately: on this repository's **Security** tab, choose **Report a vulnerability**.
Don't open a public issue for it.

Include what's affected (the tool or page, or the Docker image), how to reproduce it, and what
someone could do with it. You'll get a reply as soon as possible, and credit when the fix ships,
if you'd like it.

## What's covered

- The site at tinybench.tools and every tool on it.
- The tools library in `packages/tools`.
- The self-hosted Docker image built from this repository.

Fixes go to the live site and the latest image; older copies aren't patched.
