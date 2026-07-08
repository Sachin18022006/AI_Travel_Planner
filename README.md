# Voyager — AI Travel Planner

A multi-user web app that generates a complete, editable, AI-powered travel itinerary —
day-by-day activities, a realistic budget breakdown, hotel suggestions, a weather-aware
packing checklist, and a live "trip readiness" score.

> **Live demo:** https://ai-travel-planner-sage.vercel.app
> **API:** https://ai-travel-planner-74ab.onrender.com


---

## 1. Project overview

Voyager lets travelers plan a complete trip in seconds. Users register, log in, and
land on a personal dashboard. They fill in a short form (destination, number of days,
budget tier, interests, optional travel month), and an AI agent generates a structured
day-by-day itinerary, a budget estimate, three hotel options at different price points,
and a smart packing list. Every trip is fully editable: activities can be added or
removed, and any single day can be handed back to the AI with a free-text instruction
to be regenerated in place. Every activity and hotel links out to Google Maps so
travelers can preview the actual place before committing to a plan. All data is strictly
isolated per user at the database query level.

## 2. Tech stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | Next.js 14 (App Router) + TypeScript + Tailwind CSS | App Router gives clean route-based code splitting; TypeScript catches shape mismatches between API responses and UI components at build time. |
| Backend | Node.js + Express | Minimal, explicit, easy to reason about; no framework magic hiding what is actually happening at the HTTP layer. |
| Database | MongoDB (Mongoose ODM) | Itineraries are naturally nested/variable-shape documents (days to activities), which maps far better onto MongoDB's document model than a relational schema would. |
| Auth | JWT + bcryptjs | Stateless auth that scales horizontally without a session store; bcrypt for one-way password hashing. |
| AI agent | Google Gemini (gemini-2.5-flash) via direct REST call | Fast, cheap, and supports a strict responseMimeType: application/json mode, which removes a whole class of model-wraps-output-in-markdown parsing bugs. |

All estimated costs throughout the app are in USD for consistency across international
destinations.

## 3. Local setup

### Prerequisites
- Node.js 18+ and npm
- A MongoDB connection string (a free MongoDB Atlas cluster works)
- A free Gemini API key from Google AI Studio (optional — see note below)

### Backend
```bash
cd backend
cp .env.example .env
# edit .env: fill in MONGO_URI, JWT_SECRET, GEMINI_API_KEY
npm install
npm run dev        # starts on http://localhost:5000
```

### Frontend
```bash
cd frontend
cp .env.example .env.local
# NEXT_PUBLIC_API_URL=http://localhost:5000 is already correct for local use
npm install
npm run dev        # starts on http://localhost:3000
```

Open http://localhost:3000, register an account, and create your first trip.

> **Running without a Gemini key:** if GEMINI_API_KEY is left unset, the backend
> automatically falls back to a deterministic offline itinerary generator so the whole
> app remains fully functional with zero external dependencies.

### Deployed setup
- **Backend** — Render (Node web service). Set MONGO_URI, JWT_SECRET, GEMINI_API_KEY,
  CLIENT_ORIGIN (your frontend URL), and PORT=5000 as environment variables in the
  Render dashboard.
- **Frontend** — Vercel. Set NEXT_PUBLIC_API_URL to your Render backend URL.

## 4. High-level architecture

```
Next.js Client (App Router)
  ├─ AuthContext: holds JWT + user in localStorage, exposes login/register/logout
  ├─ api.ts: single fetch wrapper that injects Authorization: Bearer <token>
  └─ Pages: / , /login , /register , /dashboard , /dashboard/new-trip ,
            /dashboard/trip/[id]
        │
        │  REST (JSON), JWT in Authorization header
        ▼
Express API
  ├─ /api/auth   → register, login, me
  ├─ /api/trips  → CRUD + day-regeneration, ALL routes behind requireAuth middleware
  ├─ middleware/auth.js         → verifies JWT, attaches req.user.id
  ├─ middleware/errorHandler.js → one consistent error shape across the whole API
  └─ utils/aiAgent.js          → prompt construction, Gemini call, retry/backoff,
                                  offline fallback
        │
        ▼
MongoDB (Mongoose)
  ├─ User  { name, email, password (hashed) }
  └─ Trip  { userId, destination, itinerary[], hotels[], estimatedBudget, packingList[] }
```

Backend is organized by responsibility (routes to controllers to models, with
middleware and utils cutting across), keeping each file small and making it obvious
where to add the next feature.

## 5. Authentication & authorization

- Passwords are hashed with bcryptjs (10 salt rounds) in a Mongoose pre-save hook.
  Plaintext passwords are never stored, and the field has select: false so it is never
  accidentally returned by a query.
- Sessions are stateless JWTs signed with JWT_SECRET and sent as
  Authorization: Bearer token. The token payload carries only id and email.
- Data isolation: every /api/trips/* route runs through requireAuth middleware that
  decodes the JWT and attaches req.user.id. Every database query in tripController.js
  filters with both the trip _id and userId. Even if someone guesses another user's
  trip _id, the query returns no document and the API responds 404 — we do not even
  leak that the trip exists.

## 6. AI agent design

All AI logic lives in backend/utils/aiAgent.js, keeping controllers free of
provider-specific code:

- **Strict JSON contract.** The prompt instructs the model to return only a JSON
  object matching an exact shape, using Gemini's responseMimeType: application/json
  config — this avoids the classic failure mode of a model wrapping output in prose
  or markdown fences.
- **Two prompts, one shared contract:** buildItineraryPrompt for full-trip generation
  and buildRegenerateDayPrompt for single-day regeneration. The latter sends the
  existing day plus the user's free-text instruction and asks only for that one day's
  replacement — keeping the rest of the trip untouched.
- **Resilience:** withRetry retries failed or rate-limited calls with exponential
  backoff (1s, 2s, 4s, 8s, 16s) before surfacing a clean error to the user.
- **Offline fallback:** if no API key is configured, a deterministic mock generator
  produces a structurally identical response so the app never breaks on a missing key.
- **Defensive output normalization.** LLMs do not always follow exact enum values from
  the prompt. During development, Gemini occasionally returned packing categories like
  Health or Personal that are not in the defined set (Documents, Clothing, Gear,
  Other), causing Mongoose validation failures on save. tripController.js now coerces
  the AI output into known-valid values before it reaches the database. This is treated
  as a defensive boundary, not an edge case.

## 7. Features

### Core
- Multi-user registration and login
- AI-generated day-by-day itinerary based on destination, duration, budget, and interests
- Estimated budget breakdown covering transport, accommodation, food, and activities
- Three hotel suggestions spanning budget, mid-range, and luxury tiers
- Add or remove individual activities from any day
- Regenerate any single day with a custom free-text instruction

### Creative additions

**Weather-Aware Packing Assistant**
The same AI generation call cross-references the destination, travel month, and actual
planned activities to produce a categorized packing checklist. An itinerary with a
hiking day gets hiking boots; a winter trip gets a heavier jacket. Items are
interactive — checking them off persists to the database so progress is saved across
sessions.

**Trip Readiness Score**
A 0 to 100 percent gauge computed entirely client-side from data the app already has:
60 percent weight on packing-list completion, 40 percent on how many itinerary days
have at least two planned activities. Shown as an animated circular gauge with a
message that updates as the score climbs. Deliberately built as a derived metric
rather than another AI call — more value out of existing data at zero extra cost.

**Google Maps location links**
Every activity and hotel has a pin icon that opens that exact place in Google Maps in
a new tab, letting travelers preview the surroundings before they go. Uses a plain
search URL — no API key required, no added cost.

## 8. Key design decisions and trade-offs

- One generic PUT /api/trips/:id for both itinerary edits and packing toggles, rather
  than separate endpoints per field. Kept the surface area small while still
  whitelisting exactly which fields can be modified.
- JWT in localStorage rather than an httpOnly cookie — simpler across separately-deployed
  frontend and backend origins without cookie/SameSite configuration, at the cost of
  XSS exposure that a production app would close with httpOnly cookies and CSRF
  protection.
- Mongoose subdocuments for itinerary, hotels, and packingList rather than separate
  collections. A trip is always read and written as a whole, so embedding avoids
  needless joins.
- Offline AI fallback — fail open to a working app, not a crash, when the API key is
  missing or rate-limited.
- Google Maps via plain search URL rather than the Places or Distance Matrix API.
  Delivers most of the user value at zero cost; real distance calculations were scoped
  out as a future enhancement.

## 9. Known limitations

- No password-reset or email-verification flow.
- Budget and hotel figures are AI estimates, not live quotes.
- Costs are in USD only with no live currency conversion.
- No pagination on the trips list.
- Day regeneration replaces a whole day rather than supporting single-activity edits.
- Map links use a text search query, not precise geocoding. Real travel-time
  calculations would require Google's Distance Matrix API.

## 10. Repository structure

```
ai-travel-planner/
├── backend/
│   ├── config/db.js
│   ├── middleware/{auth.js, errorHandler.js}
│   ├── models/{User.js, Trip.js}
│   ├── controllers/{authController.js, tripController.js}
│   ├── routes/{authRoutes.js, tripRoutes.js}
│   ├── utils/{asyncHandler.js, aiAgent.js}
│   ├── server.js
│   └── .env.example
└── frontend/
    └── src/
        ├── app/{page.tsx, login/, register/, dashboard/}
        ├── components/{Navbar, TripCard, ItineraryDay, PackingList,
        │                TripReadiness, FlightPath}.tsx
        ├── context/AuthContext.tsx
        ├── utils/api.ts
        └── types/index.ts
```