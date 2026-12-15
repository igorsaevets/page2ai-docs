---
title: The Page2AI fetcher, for site owners
description: Who sends requests with the page2ai-core User-Agent, how Page2AI reads robots.txt and Crawl-delay, and how to keep it off a site or let it in.
head:
  - tag: script
    attrs:
      type: application/ld+json
    content: |
      {
        "@context": "https://schema.org",
        "@type": "WebPage",
        "@id": "https://page2ai.net/fetcher/",
        "name": "The Page2AI fetcher, for site owners",
        "url": "https://page2ai.net/fetcher/",
        "author": { "@id": "https://page2ai.net/about/#person" },
        "publisher": { "@id": "https://page2ai.net/about/#person" },
        "datePublished": "2026-12-02",
        "dateModified": "2026-12-14",
        "inLanguage": "en"
      }
---

You may have met Page2AI in two places: a `page2ai-core` line in your server logs, or a message in someone's AI
assistant saying that your robots.txt kept Page2AI from a page. This page says who sends those requests, what they
contain, how Page2AI reads your robots.txt, and how to reach the author. It describes `@page2ai/core` 0.4.32
(2026-12-02; 0.4.33, the same day, changed only how its optional logs are written); 0.4.31, the same day, was the
first version that reads robots.txt. 0.4.34 (2026-12-03) added request signing, which only the hosted server turns on.
0.5.5 (2026-12-14) added a stricter reading of a robots.txt that cannot be read, which, again, only the hosted server
turns on ([below](#robotstxt)).

## Who sends the requests

A person asks their AI assistant (Claude, ChatGPT, Gemini, Cursor and others) to read a page. The assistant calls
Page2AI's `page_to_markdown` tool with that one address, Page2AI fetches the page, converts it to Markdown and
returns it to the assistant. Two kinds of server do this:

- **The hosted Page2AI server** (`page2ai.igorsaevets.com`), which the assistants' Page2AI connectors call. Its
  requests come from that server. It runs core 0.5.5 (since 2026-12-14), so this page applies to it as written; it
  [signs its requests](#signed-requests-web-bot-auth), and it does not request a page when your robots.txt cannot be
  read and no copy of the last 30 days is kept ([below](#robotstxt)).
  For each page it could not read it logs the site's hostname and the reason, never the full address
  ([its privacy policy](https://page2ai.igorsaevets.com/privacy.html)).
- **The earlier hosted address** (`page2ai-mcp-remote.vercel.app`), which the published ChatGPT plugin still calls.
  It runs the same code as the hosted server without signing its requests: it reads robots.txt and keeps `Disallow`
  and `Crawl-delay` the same way, and a robots.txt it cannot read sets no rule there.
- **A Page2AI MCP server installed on a person's own computer** (`npx page2ai-mcp`). Its requests come from that
  person's own internet connection. An install reads robots.txt once it runs core 0.4.31 or later (a new install
  gets it); one that still runs an older core does not. As on the earlier hosted address, a robots.txt it cannot read
  sets no rule there.

The fetching code is the open-source library [`@page2ai/core`](https://www.npmjs.com/package/@page2ai/core) (MIT).
Other software built on it sends the same User-Agent unless it sets its own, so the User-Agent alone does not prove
that a request came from the hosted server; its signature does.

Page2AI is not a crawler: it follows no links, discovers no pages, builds no search index and trains no model. Each
request is a page that a person's assistant asked for, plus the robots.txt of its site and any redirects. Page2AI
writes no page content to disk; the Markdown goes back to the assistant that asked for it (see [Privacy](/privacy/)).

## What a request looks like

- **User-Agent:** `page2ai-core/<version> (+https://page2ai.net/fetcher/)`, for example
  `page2ai-core/0.4.32 (+https://page2ai.net/fetcher/)`. Versions up to 0.4.31 linked
  `https://github.com/igorsaevets/page2ai-core` instead; the product token `page2ai-core` is the same, so a rule
  you wrote for it still applies.
- **One HTML request per page.** Page2AI runs no scripts and loads none of the page's images, styles or scripts. It
  sends no cookies. The `Accept` header is the one Firefox sends when it opens a page, and since 0.4.32
  `Accept-Language` is `en-US,en;q=0.5`.
- **robots.txt** of each site the request goes to, read before the page and kept for up to 24 hours (below).
- **Redirects** are followed by hand, at most 10, and each new site's robots.txt is read before its page.
- **A missing intermediate certificate.** When a site sends its TLS certificate without the intermediate one,
  Page2AI downloads that certificate from the address the site's certificate names, as browsers do (since 0.4.30).
- **Limits:** a page answer larger than 10 MB is refused; a page gets 15 seconds by default (20 seconds at most on the
  hosted server); a robots.txt gets 8 seconds and its first 500 KiB are read.

Page2AI publishes no IP address list: the hosted server's address is not published, and a local install uses its
owner's connection. The hosted server signs its requests instead (next section); a local install and anything else
built on core identify themselves only by the User-Agent, which anyone can copy.

## Signed requests (Web Bot Auth)

Since 2026-12-03 the hosted server signs every https request it sends for a page or for that site's robots.txt, with
[Web Bot Auth](https://datatracker.ietf.org/doc/draft-ietf-webbotauth-httpsig-protocol/) (HTTP Message Signatures,
[RFC 9421](https://www.rfc-editor.org/rfc/rfc9421.html)). A signature proves that the request came from the server that
holds Page2AI's private key, which a copied User-Agent cannot. Each signed request carries three headers:

```text
Signature-Agent: "https://fetcher.page2ai.net"
Signature-Input: sig1=("@method" "@authority" "@path" "signature-agent");created=<unix time>;keyid="FUWXv9V9x3Rgz4djZ2ZAlSFn0mma51Q62VOoqJjrUE0";alg="ed25519";expires=<created + 65>;nonce="<64 random bytes, base64>";tag="web-bot-auth"
Signature: sig1=:<base64>:
```

- **Key directory:** `https://fetcher.page2ai.net/.well-known/http-message-signatures-directory` (also served at
  `https://fetcher.page2ai.net/`), media type `application/http-message-signatures-directory+json`. It holds one
  Ed25519 public key, and the response is itself signed (tag `http-message-signatures-directory`), so no one else can
  serve it as theirs.
- **keyid** `FUWXv9V9x3Rgz4djZ2ZAlSFn0mma51Q62VOoqJjrUE0` is the key's JWK SHA-256 thumbprint
  ([RFC 7638](https://www.rfc-editor.org/rfc/rfc7638.html)).
- **What it covers:** the method, your host, the path and the `Signature-Agent` header, plus two timestamps 65 seconds
  apart and a random value. It carries nothing about the person whose assistant asked for the page.
- **To verify** a request, fetch the key directory named in `Signature-Agent` and check the signature with any
  Web Bot Auth verifier, for example Cloudflare's open-source
  [`web-bot-auth`](https://www.npmjs.com/package/web-bot-auth) library.
- **Cloudflare** lists Page2AI as a verified agent that signs with Web Bot Auth, with this key directory, in the
  [Cloudflare Radar bots directory](https://radar.cloudflare.com/bots/directory/page2ai) (seen 2026-12-15). On the same
  day Cloudflare's own test endpoint, `https://crawltest.com/cdn-cgi/web-bot-auth`, still answered Page2AI's signed
  request with HTTP 401 "unknown public key or unknown verified bot ID for keyid": Cloudflare's request checks did not
  know the key yet, so a site behind Cloudflare may not treat these requests as a verified bot until they do.
- A Page2AI MCP server installed on someone's own computer signs nothing: it holds no Page2AI key.

## robots.txt

Page2AI follows [RFC 9309](https://www.rfc-editor.org/rfc/rfc9309.html). Before it requests a page, it reads the
robots.txt of that page's site and does not request a path the rules close to it. The person's assistant then gets a
message that quotes your rule:

```text
robots.txt of <site> disallows <path> for Page2AI: group "User-agent: <token>", rule "<rule>" (line <n>); the page was not requested (RFC 9309)
```

When the page your rule closes is one the requested page redirected to (a bot check on another host, for
example), the message says so, since 0.4.32:

```text
the requested page redirected to <address>, and robots.txt of <site> disallows that path for Page2AI: group "User-agent: <token>", rule "<rule>" (line <n>); the redirect was not followed (RFC 9309)
```

**Which group applies.** A group for `Page2AI` or `page2ai-core` (in any case); without one, the `*` group. A group
that names Page2AI replaces the `*` group for Page2AI.

Keep Page2AI off the whole site:

```text
User-agent: Page2AI
Disallow: /
```

Keep it off some paths:

```text
User-agent: Page2AI
Disallow: /account/
Disallow: /search
```

Let Page2AI in while other bots stay out:

```text
User-agent: *
Disallow: /

User-agent: Page2AI
Allow: /
```

**Matching.** The longest matching rule wins and `Allow` wins a tie; `*` and `$` work as in RFC 9309; paths are
compared percent-encoded, so `/%70rivate` is refused by `Disallow: /private`; `/robots.txt` itself is always allowed.

**When the file cannot be read:**

| robots.txt answers | Page2AI reads it as | Asked again |
| --- | --- | --- |
| 2xx | the rules in the file | after 24 hours, or after the file's `Cache-Control: max-age` (1 minute to 24 hours) |
| 404 or 410 | no rules | after 24 hours |
| another 4xx | no rules | after 1 hour |
| 429, 5xx, no answer within 8 s, a network error | the rules of a copy read in the last 30 days, while it is still in memory; with no such copy, **the hosted server does not request the page**, and the earlier hosted address and an install on a person's computer read it as no rules and request it | after 2 minutes |
| more than 5 redirects | no rules | after 2 minutes |

RFC 9309 (2.3.1.4) asks a crawler to read a robots.txt that cannot be read as complete disallow. The hosted server
(`page2ai.igorsaevets.com`), which signs its requests, does so since 2026-12-14: when your robots.txt answers 429 or
5xx, gives no answer within 8 seconds or cannot be reached, and it keeps no copy of the file read in the last 30 days,
it does not request the page, and the person's assistant gets:

```text
robots.txt of <site> could not be read (<reason>) and no copy read in the last 30 days is kept, and RFC 9309 reads such a file as disallowing the whole site, so <path> was not requested; the answer is kept for 2 minutes
```

The earlier hosted address and an install on a person's own computer read such a file as no rules, as every Page2AI
server did from 0.4.32 until then (0.4.31 read it as the whole site closed): there only a rule written in the file
keeps Page2AI out, since Page2AI is not a crawler and fetches the one page a person asked for. A change to your
robots.txt reaches the hosted server within 24 hours, or sooner if you send a shorter `max-age`.

**Crawl-delay.** Each Page2AI server spaces its own requests to one host by at least one second, or by the
`Crawl-delay` of the group that applies to Page2AI. When the wait would be longer than 10 seconds, the page is refused
instead of being requested early.

**What Page2AI does not read.** Only `User-agent`, `Allow`, `Disallow` and `Crawl-delay` lines are acted on.
Lines about how content may be used once it is read, such as Cloudflare's `Content-Signal` (`search`, `ai-input`,
`ai-train`) or the IETF draft's `Content-Usage`, and page-level tags do not keep Page2AI from a page: they state
preferences for use, not for access (the IETF draft: «Acquisition relies on Allow/Disallow rules; usage preference
relies on Content-Usage rules»). Page2AI trains no model; it hands the page's text to the assistant of the person
who asked for it. A group for another product (`GPTBot`, `CCBot`, `Google-Extended`) does not apply to Page2AI.
To keep Page2AI off a page, give it a `Disallow` rule.

## The browser extension is different

The [Page2AI Chrome extension](/webpage-to-markdown-chrome-extension/) converts the page a person has open in their
own browser. It makes no request of its own: the page was loaded by the person's browser, so robots.txt does not
apply, as for any browser. When its owner turns on the extension's Agent Bridge switch, their local Page2AI server
can ask their browser to open a page in a background tab; that request is the browser's own, with its User-Agent and
the person's cookies, and robots.txt is not read on that path either.

## Contact

- Email: support@igorsaevets.com
- Issues: [github.com/igorsaevets/page2ai-core/issues](https://github.com/igorsaevets/page2ai-core/issues)
- Security reports: GitHub's private vulnerability reporting on
  [igorsaevets/page2ai-core](https://github.com/igorsaevets/page2ai-core/security)

Changes to what the fetcher sends or reads are listed in core's
[CHANGELOG](https://github.com/igorsaevets/page2ai-core/blob/main/CHANGELOG.md).
