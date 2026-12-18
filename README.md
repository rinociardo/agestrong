# AgeStrong

A training app that protects leg power and strength with age. Each training day it
says which exercises to do, with which equipment and what load, and explains why.
It is an installable web app (PWA) for iPad, iPhone and Mac that works offline.

- Plain HTML, CSS and ES modules: no build step, no dependencies.
- Data stays on the device (IndexedDB). Export to JSON and CSV from Settings.
- Design: `docs/architecture.md`. Work list: `docs/backlog.md`.

## Run it locally

```sh
npm run serve      # http://127.0.0.1:8080
npm test           # unit tests in Node (or open tests/tests.html)
```

To try it on a phone before it is hosted, serve it over HTTPS on your tailnet:
`tailscale serve --bg 8080`, then open the `https://<machine>.<tailnet>.ts.net`
address in Safari and choose Share → Add to Home Screen.

## Release

Bump `CACHE` in `sw.js` on every release, so installed copies pick up the change.

## Safety

The app applies fixed safety rules and shows numbers and rules, never a diagnosis.
Red-flag symptoms stop the session with a message to contact a doctor.
