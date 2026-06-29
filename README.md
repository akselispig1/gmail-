# Gmail — AI-powered inbox

A simplified Gmail interface that:
- **Auto-detects verification codes** and shows them at the top, large and copyable
- **Surfaces emails that need replies**, sorted by priority
- **Auto-drafts AI replies** and saves them directly to your Gmail drafts on load
- **Daily summary** — a short digest of everything that came in today

## Setup

1. **Google OAuth** — create a project at [console.cloud.google.com](https://console.cloud.google.com), enable the Gmail API, and create OAuth 2.0 credentials. Add `http://localhost:3000/api/auth/callback/google` as an authorised redirect URI.

2. **Anthropic API key** — get one at [console.anthropic.com](https://console.anthropic.com).

3. Copy `.env.example` to `.env.local` and fill in the values:
   ```
   GOOGLE_CLIENT_ID=...
   GOOGLE_CLIENT_SECRET=...
   NEXTAUTH_URL=http://localhost:3000
   NEXTAUTH_SECRET=<run: openssl rand -base64 32>
   ANTHROPIC_API_KEY=...
   ```

4. Run:
   ```bash
   npm install
   npm run dev
   ```

Open [http://localhost:3000](http://localhost:3000), sign in with Google, and the app analyses your inbox and saves all AI drafts automatically.
