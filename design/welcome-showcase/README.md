# Welcome screen showcase

A dev-only page that shows the new StewardMD welcome screen (`welcome-hero.js`) live in the top-left phone of a
2 x 2 grid, next to three lightweight style placeholders. `design/` is never served in production.

## Run it (one command)

```
npm run welcome:showcase
```

Then open http://localhost:8905/design/welcome-showcase/index.html (set `PORT=` to use another port).

## What is real and what is a placeholder

- Top left: the actual welcome screen code the app uses, mounted with `SMD_WELCOME.mount(el, { embedded: true })`.
  The arrow animates out and shows a stand-in for the next step ("Who are you?"), then the welcome comes back.
- The other three phones are illustrations of the style only (glass overview, plan path, dark card). Their figures
  are placeholders, not app data.

## In the app

The welcome is step 9 of the before-sign-in onboarding (`onboard-v2.js`), ahead of "Who are you?". Turn it off on a
phone with `localStorage.setItem("smd_welcome_hero", "0")`.
