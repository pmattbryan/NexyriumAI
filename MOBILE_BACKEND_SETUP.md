# Mobile AI Backend Setup

The Android APK cannot call Vite's local `/api/llm` middleware after it is installed on a phone. It needs a hosted backend URL.

This project now includes a production backend at:

```bash
server/index.js
```

It serves:

```text
GET  /health
POST /api/llm
POST /api/llm/stream
GET  /api/image/proxy?prompt=
```

## Deploy

Deploy the repo to a Node host such as Render, Railway, Fly.io, or any VPS.

For Render, `render.yaml` is included. Set these environment variables in the hosting dashboard:

```bash
GROQ_API_KEY=your_groq_key
GROQ_MODEL=llama-3.1-8b-instant
GROQ_REASONING_MODEL=llama-3.3-70b-versatile
GROQ_FALLBACK_MODEL=llama-3.1-8b-instant
```

The host should run:

```bash
npm install
npm run build
npm start
```

Check that the backend is online by opening:

```text
https://your-backend-domain.com/health
```

## Connect The APK

After the backend is deployed, add this to `.env`:

```bash
VITE_AI_API_BASE_URL=https://your-backend-domain.com
```

Then rebuild the mobile app:

```bash
npm run build
npx cap sync android
cd android
.\gradlew.bat assembleRelease
```

The Groq API key stays on the backend. Do not put it in frontend code.
