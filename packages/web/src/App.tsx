import { createClient } from "@aryalabs/openauth/client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./App.css";

type PortalEvent = {
  sk: string;
  createdAt: string;
  detail?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
};

const authUrl = import.meta.env.VITE_AUTH_URL;
const apiUrl = import.meta.env.VITE_API_URL;

const client = createClient({
  clientID: "winter-portal-web",
  issuer: authUrl,
});

const CHALLENGE_KEY = "winter-portal-pkce";

export function App() {
  const [eventType, setEventType] = useState("portal.event.created");
  const [detail, setDetail] = useState('{"message":"hello"}');
  const [events, setEvents] = useState<PortalEvent[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [token, setToken] = useState<string | null>(() => localStorage.getItem("access_token"));
  const hasExchanged = useRef(false);

  const decodedUser = useMemo(() => {
    if (!token) return null;
    try {
      const [, payload] = token.split(".");
      if (!payload) return null;
      const decoded = JSON.parse(atob(payload));
      return decoded;
    } catch (error) {
      console.warn("Unable to decode token", error);
      return null;
    }
  }, [token]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const code = url.searchParams.get("code");
    const storedChallenge = sessionStorage.getItem(CHALLENGE_KEY);
    if (!code || !storedChallenge) return;

    const { verifier, redirectUri } = JSON.parse(storedChallenge) as { verifier: string; redirectUri: string };
    if (hasExchanged.current) return;
    hasExchanged.current = true;

    (async () => {
      const exchanged = await client.exchange(code, redirectUri, verifier);
      if ("err" in exchanged && exchanged.err) {
        setStatus("Failed to finish login flow");
        return;
      }
      localStorage.setItem("access_token", exchanged.tokens.access);
      localStorage.setItem("refresh_token", exchanged.tokens.refresh);
      setToken(exchanged.tokens.access);
      sessionStorage.removeItem(CHALLENGE_KEY);
      url.searchParams.delete("code");
      window.history.replaceState({}, "", url);
      setStatus("Signed in successfully");
    })();
  }, []);

  const ensureAuth = useCallback(() => {
    if (!token) {
      throw new Error("Sign in before calling the API");
    }
    return token;
  }, [token]);

  const refreshEvents = useCallback(async () => {
    if (!apiUrl) {
      setStatus("API URL missing");
      return;
    }
    setIsLoading(true);
    try {
      const response = await fetch(`${apiUrl}/events?type=${encodeURIComponent(eventType)}`, {
        headers: {
          Authorization: `Bearer ${ensureAuth()}`,
        },
      });
      if (!response.ok) {
        throw new Error(`Unable to load events (${response.status})`);
      }
      const body = (await response.json()) as PortalEvent[];
      setEvents(body);
    } catch (error) {
      setStatus((error as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, [apiUrl, ensureAuth, eventType]);

  const publishEvent = useCallback(
    async (event: React.FormEvent) => {
      event.preventDefault();
      if (!apiUrl) {
        setStatus("API URL missing");
        return;
      }

      let parsedDetail: Record<string, unknown> = {};
      try {
        parsedDetail = detail ? (JSON.parse(detail) as Record<string, unknown>) : {};
      } catch {
        setStatus("Detail must be valid JSON");
        return;
      }

      try {
        const response = await fetch(`${apiUrl}/events`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${ensureAuth()}`,
          },
          body: JSON.stringify({ type: eventType, detail: parsedDetail }),
        });
        if (!response.ok) {
          throw new Error(`Unable to publish event (${response.status})`);
        }
        setStatus("Event accepted");
        setDetail("{}");
        await refreshEvents();
      } catch (error) {
        setStatus((error as Error).message);
      }
    },
    [apiUrl, detail, ensureAuth, eventType, refreshEvents]
  );

  const beginLogin = useCallback(async () => {
    const redirectUri = window.location.origin;
    const { challenge, url } = await client.authorize(redirectUri, "code", { pkce: true });
    sessionStorage.setItem(CHALLENGE_KEY, JSON.stringify({ ...challenge, redirectUri }));
    window.location.href = url;
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem("access_token");
    localStorage.removeItem("refresh_token");
    setToken(null);
    setEvents([]);
  }, []);

  return (
    <div className="app-shell">
      <header>
        <div>
          <h1>Winter Portal</h1>
          <p>Serverless event playground powered by SST, OpenAuth, and DynamoDB.</p>
        </div>
        <div className="auth-buttons">
          {token ? (
            <>
              <span className="pill">{decodedUser?.email ?? "Signed in"}</span>
              <button type="button" onClick={logout}>
                Sign out
              </button>
            </>
          ) : (
            <button type="button" onClick={beginLogin}>
              Sign in with OpenAuth
            </button>
          )}
        </div>
      </header>

      <main>
        <section>
          <h2>Send an event</h2>
          <form onSubmit={publishEvent} className="panel">
            <label>
              Detail type
              <input value={eventType} onChange={(event) => setEventType(event.target.value)} required />
            </label>
            <label>
              Detail JSON
              <textarea value={detail} onChange={(event) => setDetail(event.target.value)} rows={6} spellCheck={false} />
            </label>
            <div className="actions">
              <button type="submit">Publish to EventBridge</button>
              <button type="button" onClick={refreshEvents} disabled={isLoading}>
                {isLoading ? "Loading..." : "Refresh feed"}
              </button>
            </div>
          </form>
        </section>

        <section>
          <h2>Recent events</h2>
          <div className="panel event-feed">
            {events.length === 0 ? (
              <p className="empty">No events recorded yet.</p>
            ) : (
              <ul>
                {events.map((entry) => (
                  <li key={entry.sk}>
                    <div>
                      <strong>{new Date(entry.createdAt).toLocaleString()}</strong>
                      <pre>{JSON.stringify(entry.detail ?? {}, null, 2)}</pre>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </main>

      {status && (
        <footer>
          <span>{status}</span>
          <button type="button" onClick={() => setStatus(null)}>
            Clear
          </button>
        </footer>
      )}
    </div>
  );
}

export default App;
