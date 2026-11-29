# Indian Railway Static Data API (portable serverless functions)

A small Node.js project that fetches eRail's published train route/fare HTML and parses it into JSON.

It is **not tied to Vercel**. The core handler uses the standard Web `Request` / `Response` API, so it can be adapted to serverless or edge platforms. `server.js` is only a tiny local HTTP adapter for development.

## Requirements

- Node.js 20+
- npm

## Run locally

```bash
npm install
npm run dev
```

The local server starts at `http://127.0.0.1:3000`.

## Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | Health check |
| GET | `/api/train/12305` | Train summary and full route |
| GET | `/api/train/12305/route?from=HWH&to=NDLS` | Complete route and selected journey segment |
| GET | `/api/train/12305/fare?from=HWH&to=NDLS` | Fare tables from eRail |
| GET | `/api/train-fare/12305?from=HWH&to=NDLS` | Fare alias |

The `/api` prefix is optional, so `/train/12305` also works locally.

## Test with curl

```bash
curl http://127.0.0.1:3000/api/health
curl "http://127.0.0.1:3000/api/train/12305"
curl "http://127.0.0.1:3000/api/train/12305/route?from=HWH&to=NDLS"
curl "http://127.0.0.1:3000/api/train/12305/fare?from=HWH&to=NDLS"
```

## Serverless handler

The portable handler is `functions/api.js`:

```js
import { handler } from './functions/api.js';

const response = await handler(request); // standard Web Request
```

It returns a standard Web `Response`. To deploy on a serverless platform, connect this handler using that platform's adapter/convention. No Vercel package or Vercel configuration is included.

The files in `functions/` are lightweight entry-point placeholders; `functions/api.js` contains the actual route dispatcher.

## Data returned

### Route

- Train number/name/type
- Source and destination
- All route stations
- Station code and name
- Scheduled arrival/departure
- Halt minutes
- Cumulative distance
- Day number and platform where available
- Running days and available classes
- Selected segment distance

### Fare

- Classes listed on eRail's fare table
- Total fare rows (General/Tatkal, where present)
- Individual passenger fare rows (Adult/Child, where present)

## Important limitations

- This is an unofficial HTML parser, not a documented eRail API.
- The eRail page structure may change; parsing can break.
- The timetable is the published schedule, not live train running data.
- The date is not used to request a date-specific schedule. The route response provides the published timetable.
- Fare output is what eRail displays for the selected station pair. It is not an independently verified official fare quote.
- No unlimited request guarantee: eRail can rate-limit or block automated traffic. Use moderate caching and comply with eRail's terms/permissions.
- Do not add browser cookies copied from DevTools. The code intentionally makes a clean server-side request without personal session cookies.

## Project layout

```text
.
├── functions/
│   ├── api.js       # portable serverless Request -> Response handler
│   ├── health.js    # function entry-point placeholder
│   ├── train.js     # function entry-point placeholder
│   ├── route.js     # function entry-point placeholder
│   └── fare.js      # function entry-point placeholder
├── lib/
│   └── erail.js     # eRail fetch + HTML parsing
├── server.js        # local development adapter
└── package.json
```
