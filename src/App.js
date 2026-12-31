import { useState, useEffect, useCallback, useRef } from "react";

const MCP_BASE = process.env.REACT_APP_MCP_BASE || "http://localhost:3001";
const AGENT_BASE = process.env.REACT_APP_AGENT_BASE || "http://localhost:3002";
// NexaRank login is used once to prove the user holds SUPER_ADMIN; after that the
// agent's own 8-hour session cookie is used for everything (works during a NexaRank outage).
const NEXARANK_BASE = process.env.REACT_APP_NEXARANK_BASE || "/nexarank";
const REFRESH_INTERVAL = 30000;
// Which product's API the metric cards describe. The Ops Agent chat always covers both.
const PRODUCTS = [
  { id: "searchx", name: "SearchX", job: "search-api" },
  { id: "nexarank", name: "NexaRank", job: "nexarank-api" },
];

const STYLES = `
  @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@300;400;500;600;700&family=IBM+Plex+Sans:wght@300;400;500;600&display=swap');

  :root {
    /* Light theme: white background, dark text, accents darkened for contrast on white. */
    --bg: #ffffff;
    --bg2: #f6f8fa;
    --bg3: #eef2f6;
    --border: #d0d7de;
    --border2: #b6c2cf;
    --text: #0f172a;
    --text2: #1f2937;
    --text3: #374151;
    --amber: #92400e;
    --amber2: #b45309;
    --green: #047857;
    --green2: #059669;
    --red: #b91c1c;
    --red2: #dc2626;
    --blue: #1d4ed8;
    --cyan: #0e7490;
  }

  * { box-sizing: border-box; margin: 0; padding: 0; }

  body {
    background: var(--bg);
    color: var(--text);
    font-family: 'IBM Plex Mono', monospace;
    min-height: 100vh;
    overflow-x: hidden;
  }

  body::before {
    content: '';
    position: fixed;
    inset: 0;
    background: repeating-linear-gradient(
      0deg,
      transparent,
      transparent 2px,
      transparent 2px,
      transparent 4px
    );
    pointer-events: none;
    z-index: 9999;
  }

  ::-webkit-scrollbar { width: 4px; }
  ::-webkit-scrollbar-track { background: var(--bg); }
  ::-webkit-scrollbar-thumb { background: var(--border2); border-radius: 2px; }

  input:focus { outline: none; }

  @keyframes blink {
    0%, 100% { opacity: 1; }
    50% { opacity: 0; }
  }

  @keyframes fadeSlideIn {
    from { opacity: 0; transform: translateY(6px); }
    to { opacity: 1; transform: translateY(0); }
  }

  @keyframes pulse-green {
    0%, 100% { box-shadow: 0 0 4px var(--green2); }
    50% { box-shadow: 0 0 12px var(--green); }
  }

  @keyframes pulse-red {
    0%, 100% { box-shadow: 0 0 4px var(--red2); }
    50% { box-shadow: 0 0 12px var(--red); }
  }

  @keyframes spin {
    to { transform: rotate(360deg); }
  }

  @keyframes scanline {
    0% { transform: translateY(-100%); }
    100% { transform: translateY(100vh); }
  }

  .metric-card {
    animation: fadeSlideIn 0.3s ease both;
  }

  .chat-message {
    animation: fadeSlideIn 0.2s ease both;
  }
`;

function StatusDot({ status }) {
  const colors = {
    healthy: "var(--green)",
    warning: "var(--amber)",
    critical: "var(--red)",
    degraded: "var(--amber)",
    unknown: "var(--text3)",
    up: "var(--green)",
    down: "var(--red)",
  };
  const color = colors[status] || "var(--text3)";
  return (
    <span style={{
      display: "inline-block", width: 8, height: 8, borderRadius: "50%",
      background: color,
      boxShadow: `0 0 6px ${color}`,
      animation: status === "healthy" || status === "up" ? "pulse-green 2s infinite" : 
                 status === "critical" || status === "down" ? "pulse-red 2s infinite" : "none",
      flexShrink: 0,
    }} />
  );
}

function MetricCard({ title, value, unit, status, detail, delay = 0 }) {
  const statusColors = {
    healthy: "var(--green)",
    warning: "var(--amber)",
    critical: "var(--red)",
    unknown: "var(--text3)",
  };
  const accent = statusColors[status] || "var(--text3)";

  return (
    <div className="metric-card" style={{
      background: "var(--bg2)",
      border: `1px solid var(--border)`,
      borderTop: `2px solid ${accent}`,
      borderRadius: 4,
      padding: "20px 24px",
      animationDelay: `${delay}ms`,
      position: "relative",
      overflow: "hidden",
    }}>
      <div style={{
        position: "absolute", top: 0, right: 0, bottom: 0,
        width: 2, background: `linear-gradient(to bottom, ${accent}33, transparent)`,
      }} />

      <div style={{ fontSize: 10, color: "var(--text3)", letterSpacing: 2, marginBottom: 12, textTransform: "uppercase" }}>
        {title}
      </div>

      <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginBottom: 8 }}>
        <span style={{ fontSize: 32, fontWeight: 600, color: accent, letterSpacing: -1, lineHeight: 1 }}>
          {value ?? <span style={{ fontSize: 20, color: "var(--text3)" }}>N/A</span>}
        </span>
        {unit && value !== null && value !== undefined && (
          <span style={{ fontSize: 12, color: "var(--text2)" }}>{unit}</span>
        )}
      </div>

      {detail && (
        <div style={{ fontSize: 11, color: "var(--text2)", lineHeight: 1.5 }}>{detail}</div>
      )}

      {status && (
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 10 }}>
          <StatusDot status={status} />
          <span style={{ fontSize: 10, color: "var(--text3)", textTransform: "uppercase", letterSpacing: 1 }}>
            {status}
          </span>
        </div>
      )}
    </div>
  );
}

function PodHealthCard({ pods, delay = 0 }) {
  return (
    <div className="metric-card" style={{
      background: "var(--bg2)", border: "1px solid var(--border)",
      borderTop: "2px solid var(--cyan)", borderRadius: 4, padding: "20px 24px",
      animationDelay: `${delay}ms`,
    }}>
      <div style={{ fontSize: 10, color: "var(--text3)", letterSpacing: 2, marginBottom: 12, textTransform: "uppercase" }}>
        Pod Health
      </div>
      {!pods || pods.length === 0 ? (
        <div style={{ fontSize: 12, color: "var(--text3)" }}>No pod data</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {pods.map((pod, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <StatusDot status={pod.status} />
              <div>
                <div style={{ fontSize: 12, color: "var(--text)", fontWeight: 500 }}>
                  {pod.pod?.split("-").slice(-2).join("-")}
                </div>
                <div style={{ fontSize: 10, color: "var(--text3)" }}>{pod.instance}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ThroughputSparkline({ points }) {
  if (!points || points.length < 2) {
    return (
      <div style={{ height: 60, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <span style={{ fontSize: 11, color: "var(--text3)" }}>No trend data</span>
      </div>
    );
  }

  const max = Math.max(...points.map(p => p.rpm), 1);
  const width = 400;
  const height = 60;
  const pts = points.map((p, i) => {
    const x = (i / (points.length - 1)) * width;
    const y = height - (p.rpm / max) * height * 0.85 - 5;
    return `${x},${y}`;
  });
  const pathD = `M ${pts.join(" L ")}`;
  const areaD = `M 0,${height} L ${pts.join(" L ")} L ${width},${height} Z`;

  return (
    <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
      <defs>
        <linearGradient id="sparkGrad" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="var(--amber)" stopOpacity="0.3" />
          <stop offset="100%" stopColor="var(--amber)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaD} fill="url(#sparkGrad)" />
      <path d={pathD} fill="none" stroke="var(--amber)" strokeWidth="1.5" />
    </svg>
  );
}

function ChatPanel({ summary, trendPoints, product, onLoggedOut }) {
  const [messages, setMessages] = useState([{
    role: "assistant",
    content: "Ops Agent online. I investigate with read-only tools (health, metrics, logs) and cite my evidence. I never change anything — I suggest, you act.",
  }]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [agentInfo, setAgentInfo] = useState(null);
  useEffect(() => { sessionStorage.removeItem("opsToken"); }, []); // token field removed; clear any old copy
  useEffect(() => { fetch(`${AGENT_BASE}/agent/info`).then(r => r.json()).then(setAgentInfo).catch(() => setAgentInfo(null)); }, []);

  // NR-222: the console no longer calls a model. It sends the question to the
  // read-only Ops Agent, which investigates with MCP tools and returns a report
  // plus every step it took.
  const sendMessage = async (text) => {
    if (!text?.trim() || loading) return;
    setMessages(prev => [...prev, { role: "user", content: text }]);
    setInput("");
    setLoading(true);
    try {
      const res = await fetch(`${AGENT_BASE}/agent/ask`, {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: text }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) { onLoggedOut(); throw new Error("your session has ended — please log in again"); }
      if (!res.ok) throw new Error(data.error || `agent error ${res.status}`);
      setMessages(prev => [...prev, {
        role: "assistant", content: data.text, steps: data.steps || [],
        meta: `${data.provider}/${data.model} · ${(data.ms / 1000).toFixed(1)}s · ${data.evidence?.length ?? 0} tool calls · stopped by ${data.stoppedBy}`,
      }]);
    } catch (e) {
      setMessages(prev => [...prev, { role: "assistant", content: `⚠ ${e.message}` }]);
    } finally {
      setLoading(false);
    }
  };

  const SUGGESTED = product === "nexarank" ? [
    "Is nexarank-api healthy?",
    "Why are there errors in nexarank-api?",
    "Is enrich slow right now?",
    "Search looks wrong. What is broken?",
  ] : [
    "Is search healthy right now?",
    "Why are there errors in search-api?",
    "Search looks wrong. What is broken?",
    "Is nexarank-api healthy?",
  ];

  return (
    <div style={{
      display: "flex", flexDirection: "column", height: "100%",
      background: "var(--bg2)", border: "1px solid var(--border)", borderRadius: 4,
    }}>
      {/* Header */}
      <div style={{
        padding: "14px 20px", borderBottom: "1px solid var(--border)",
        display: "flex", alignItems: "center", justifyContent: "space-between",
      }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 600, color: "var(--amber)", letterSpacing: 2, textTransform: "uppercase" }}>
            ◈ AI Console
          </div>
          <div style={{ fontSize: 10, color: "var(--text3)", marginTop: 2 }}>
            {agentInfo ? `${agentInfo.model} · read-only agent · MCP tools` : "agent unreachable"}
          </div>
        </div>
        <div style={{
          fontSize: 10, color: summary?.overall_status === "healthy" ? "var(--green)" : "var(--amber)",
          display: "flex", alignItems: "center", gap: 6,
        }}>
          <StatusDot status={summary?.overall_status || "unknown"} />
          {summary?.overall_status?.toUpperCase() || "CONNECTING"}
        </div>
      </div>

      {/* Messages */}
      <div style={{
        flex: 1, overflowY: "auto", padding: 16,
        display: "flex", flexDirection: "column", gap: 12,
      }}>
        {messages.map((msg, i) => (
          <div key={i} className="chat-message" style={{
            display: "flex",
            justifyContent: msg.role === "user" ? "flex-end" : "flex-start",
          }}>
            {msg.role === "assistant" && (
              <div style={{
                width: 20, height: 20, borderRadius: 2,
                background: "var(--amber2)", color: "var(--bg)",
                fontSize: 10, fontWeight: 700, display: "flex",
                alignItems: "center", justifyContent: "center",
                flexShrink: 0, marginRight: 8, marginTop: 2,
              }}>◈</div>
            )}
            <div style={{
              maxWidth: "80%",
              background: msg.role === "user" ? "var(--bg3)" : "transparent",
              border: msg.role === "user" ? "1px solid var(--border2)" : "none",
              borderRadius: 4, padding: msg.role === "user" ? "8px 12px" : "2px 0",
              fontSize: 12, lineHeight: 1.7, color: "var(--text)",
              fontFamily: "'IBM Plex Mono', monospace",
            }}>
              <div style={{ whiteSpace: "pre-wrap" }}>{msg.content}</div>
              {msg.steps?.length > 0 && (
                <details style={{ marginTop: 8, fontSize: 10, color: "var(--text2)" }}>
                  <summary style={{ cursor: "pointer" }}>{msg.steps.length} steps · {msg.meta}</summary>
                  {msg.steps.map(s => (
                    <div key={s.n} style={{ marginTop: 4, color: s.status === "error" || s.kind === "tool_rejected" || s.kind === "limit" ? "var(--amber)" : "var(--text2)" }}>
                      {s.n}. {s.summary}{s.args ? ` ${JSON.stringify(s.args)}` : ""}{s.ms != null ? ` · ${s.ms}ms` : ""}{s.resultChars != null ? ` · ${s.resultChars} chars` : ""}
                    </div>
                  ))}
                </details>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <div style={{
              width: 20, height: 20, borderRadius: 2,
              background: "var(--amber2)", color: "var(--bg)",
              fontSize: 10, fontWeight: 700, display: "flex",
              alignItems: "center", justifyContent: "center", flexShrink: 0,
            }}>◈</div>
            <div style={{ display: "flex", gap: 4 }}>
              {[0, 1, 2].map(i => (
                <div key={i} style={{
                  width: 6, height: 6, borderRadius: "50%",
                  background: "var(--amber)",
                  animation: `blink 1s ${i * 0.2}s infinite`,
                }} />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Suggested prompts */}
      {messages.length <= 1 && (
        <div style={{ padding: "0 16px 12px", display: "flex", flexWrap: "wrap", gap: 6 }}>
          {SUGGESTED.map(s => (
            <button key={s} onClick={() => sendMessage(s)} style={{
              background: "var(--bg3)", border: "1px solid var(--border2)",
              borderRadius: 3, padding: "4px 10px", fontSize: 10,
              color: "var(--text2)", cursor: "pointer",
              fontFamily: "'IBM Plex Mono', monospace", letterSpacing: 0.3,
              transition: "border-color 0.15s",
            }}>{s}</button>
          ))}
        </div>
      )}

      {/* Input */}
      <div style={{
        padding: "12px 16px", borderTop: "1px solid var(--border)",
        display: "flex", gap: 8,
      }}>
        <input
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === "Enter" && !e.shiftKey && sendMessage(input)}
          placeholder="Query the system..."
          style={{
            flex: 1, background: "var(--bg3)", border: "1px solid var(--border2)",
            borderRadius: 3, padding: "9px 12px", color: "var(--text)",
            fontSize: 12, fontFamily: "'IBM Plex Mono', monospace",
          }}
        />
        <button
          onClick={() => sendMessage(input)}
          disabled={loading || !input.trim()}
          style={{
            background: loading || !input.trim() ? "var(--bg3)" : "var(--amber2)",
            border: "1px solid var(--border2)", borderRadius: 3,
            padding: "9px 14px", cursor: loading || !input.trim() ? "not-allowed" : "pointer",
            color: loading || !input.trim() ? "var(--text3)" : "var(--bg)",
            fontSize: 13, fontWeight: 700, transition: "all 0.15s",
            fontFamily: "'IBM Plex Mono', monospace",
          }}
        >↑</button>
      </div>
    </div>
  );
}

function LoginScreen({ onLoggedIn }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    if (busy || !username || !password) return;
    setBusy(true);
    setError(null);
    try {
      // 1. Log in to NexaRank directly. The password never reaches the Ops Agent.
      let res;
      try {
        res = await fetch(`${NEXARANK_BASE}/api/v1/auth/login`, {
          method: "POST", credentials: "same-origin",
          headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }),
        });
      } catch {
        throw new Error("NexaRank is unreachable. New logins need NexaRank; an existing session keeps working.");
      }
      const data = await res.json().catch(() => ({}));
      if (res.status >= 500 || (!res.ok && !data.error)) throw new Error("NexaRank is unavailable. New logins need NexaRank; an existing session keeps working.");
      if (!res.ok || !data.token) throw new Error(data.error || "login failed");
      // 2. The console only needs NexaRank's short-lived access token once, so
      //    revoke the 7-day NexaRank refresh session the login just created.
      fetch(`${NEXARANK_BASE}/api/v1/auth/logout`, { method: "POST", credentials: "same-origin" }).catch(() => undefined);
      // 3. Exchange it for the agent's own 8-hour session cookie.
      const s = await fetch(`${AGENT_BASE}/auth/session`, {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: data.token }),
      });
      const sd = await s.json().catch(() => ({}));
      if (!s.ok) throw new Error(sd.error || `could not start a session (${s.status})`);
      onLoggedIn({ user: sd.user, expiresAt: sd.expiresAt });
    } catch (err) {
      setError(err.message);
    } finally {
      setPassword("");
      setBusy(false);
    }
  };

  const field = {
    width: "100%", background: "var(--bg)", border: "1px solid var(--border2)", borderRadius: 3,
    padding: "9px 12px", color: "var(--text)", fontSize: 13, fontFamily: "'IBM Plex Mono', monospace", marginTop: 4,
  };
  return (
    <>
      <style>{STYLES}</style>
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--bg)" }}>
        <form onSubmit={submit} style={{
          width: 360, background: "var(--bg2)", border: "1px solid var(--border)", borderTop: "2px solid var(--amber2)",
          borderRadius: 4, padding: "28px 28px 24px",
        }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: "var(--text)" }}>Platform Ops</div>
          <div style={{ fontSize: 10, color: "var(--text3)", letterSpacing: 1.5, textTransform: "uppercase", marginTop: 4, marginBottom: 22 }}>
            SearchX + NexaRank · sign in
          </div>
          <label style={{ fontSize: 11, color: "var(--text2)" }}>NexaRank username
            <input name="username" autoComplete="username" value={username} onChange={e => setUsername(e.target.value)} style={field} autoFocus />
          </label>
          <div style={{ height: 14 }} />
          <label style={{ fontSize: 11, color: "var(--text2)" }}>Password
            <input name="password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} style={field} />
          </label>
          {error && <div style={{ marginTop: 14, fontSize: 11, color: "var(--red)", lineHeight: 1.5 }}>⚠ {error}</div>}
          <button type="submit" disabled={busy || !username || !password} style={{
            marginTop: 20, width: "100%", padding: "10px 0", border: "none", borderRadius: 3,
            background: busy || !username || !password ? "var(--bg3)" : "var(--amber2)",
            color: busy || !username || !password ? "var(--text3)" : "var(--bg)",
            fontSize: 12, fontWeight: 700, cursor: busy ? "wait" : "pointer", fontFamily: "'IBM Plex Mono', monospace",
          }}>{busy ? "Signing in…" : "Sign in"}</button>
          <div style={{ marginTop: 16, fontSize: 10, color: "var(--text3)", lineHeight: 1.6 }}>
            Requires a NexaRank account with the SUPER_ADMIN role. You stay signed in for 8 hours,
            and the console keeps working if NexaRank goes down.
          </div>
        </form>
      </div>
    </>
  );
}

export default function App() {
  // undefined = still checking, null = logged out, { user, expiresAt } = logged in
  const [session, setSession] = useState(undefined);
  useEffect(() => {
    fetch(`${AGENT_BASE}/auth/me`, { credentials: "same-origin" })
      .then(r => (r.ok ? r.json() : null))
      .then(d => setSession(d ? { user: d.user, expiresAt: d.expiresAt } : null))
      .catch(() => setSession(null));
  }, []);
  // End the session in the UI when it expires.
  useEffect(() => {
    if (!session?.expiresAt) return;
    const ms = Date.parse(session.expiresAt) - Date.now();
    const t = setTimeout(() => setSession(null), Math.max(0, ms));
    return () => clearTimeout(t);
  }, [session]);

  const loggedOut = useCallback(() => setSession(null), []);
  if (session === undefined) return <style>{STYLES}</style>;
  if (session === null) return <LoginScreen onLoggedIn={setSession} />;
  return <Console session={session} onLoggedOut={loggedOut} />;
}

function Console({ session, onLoggedOut }) {
  const [summary, setSummary] = useState(null);
  const [trend, setTrend] = useState([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [error, setError] = useState(null);
  const [product, setProduct] = useState(() =>
    PRODUCTS.some(p => p.id === localStorage.getItem("opsProduct")) ? localStorage.getItem("opsProduct") : "searchx");
  const productInfo = PRODUCTS.find(p => p.id === product) || PRODUCTS[0];
  const latestRequest = useRef(0);

  const switchProduct = (id) => {
    if (id === product) return;
    localStorage.setItem("opsProduct", id);
    setSummary(null);
    setTrend([]);
    setLoading(true);
    setProduct(id);
  };

  const fetchMetrics = useCallback(async () => {
    const requestId = ++latestRequest.current;
    try {
      const get = async (path) => {
        const r = await fetch(`${MCP_BASE}${path}`, { credentials: "same-origin" });
        if (r.status === 401) { onLoggedOut(); throw new Error("session ended"); }
        return r.json();
      };
      const [summaryRes, trendRes] = await Promise.all([
        get(`/tools/summary?product=${product}`),
        get(`/tools/throughput_trend?product=${product}`),
      ]);
      // Ignore a slow response for the product we just switched away from.
      if (requestId !== latestRequest.current) return;
      setSummary(summaryRes);
      setTrend(trendRes.points || []);
      setLastUpdated(new Date());
      setError(null);
    } catch (e) {
      setError("Cannot reach prometheus-mcp server");
    } finally {
      if (requestId === latestRequest.current) setLoading(false);
    }
  }, [product, onLoggedOut]);

  useEffect(() => {
    fetchMetrics();
    const interval = setInterval(fetchMetrics, REFRESH_INTERVAL);
    return () => clearInterval(interval);
  }, [fetchMetrics]);

  const overallStatus = summary?.overall_status || "unknown";
  const statusColor = {
    healthy: "var(--green)", warning: "var(--amber)",
    critical: "var(--red)", unknown: "var(--text3)",
  }[overallStatus] || "var(--text3)";

  return (
    <>
      <style>{STYLES}</style>

      {/* Top bar */}
      <header style={{
        background: "var(--bg2)", borderBottom: "1px solid var(--border)",
        padding: "0 24px", height: 52,
        display: "flex", alignItems: "center", justifyContent: "space-between",
        position: "sticky", top: 0, zIndex: 100,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{
              width: 28, height: 28, background: "var(--amber2)",
              borderRadius: 4, display: "flex", alignItems: "center",
              justifyContent: "center", fontSize: 14, color: "var(--bg)", fontWeight: 700,
            }}>∆</div>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text)", letterSpacing: 0.5 }}>
                Platform Ops
              </div>
              <div style={{ fontSize: 9, color: "var(--text3)", letterSpacing: 1.5, textTransform: "uppercase" }}>
                AI Operations Console · SearchX + NexaRank
              </div>
            </div>
          </div>

          <div style={{ width: 1, height: 28, background: "var(--border)" }} />

          {/* Product switch */}
          <div role="tablist" aria-label="Product" style={{ display: "flex", border: "1px solid var(--border2)", borderRadius: 4, overflow: "hidden" }}>
            {PRODUCTS.map(p => (
              <button key={p.id} role="tab" aria-selected={p.id === product} onClick={() => switchProduct(p.id)} style={{
                background: p.id === product ? "var(--amber2)" : "var(--bg)",
                color: p.id === product ? "var(--bg)" : "var(--text2)",
                border: "none", padding: "6px 14px", cursor: "pointer", fontSize: 11, fontWeight: 600,
                fontFamily: "'IBM Plex Mono', monospace", letterSpacing: 0.5,
              }}>{p.name}</button>
            ))}
          </div>

          <div style={{ width: 1, height: 28, background: "var(--border)" }} />

          <div style={{ display: "flex", alignItems: "center", gap: 8 }} title={`${productInfo.name} overall status`}>
            <StatusDot status={overallStatus} />
            <span style={{ fontSize: 11, color: statusColor, fontWeight: 600, letterSpacing: 1, textTransform: "uppercase" }}>
              {overallStatus}
            </span>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          {lastUpdated && (
            <div style={{ fontSize: 10, color: "var(--text3)" }}>
              Updated {lastUpdated.toLocaleTimeString()} · auto-refresh 30s
            </div>
          )}
          <div style={{ fontSize: 10, color: "var(--text2)" }} title="Ops session (independent of NexaRank once started)">
            {session.user}{session.expiresAt ? ` · session until ${new Date(session.expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}
          </div>
          <button
            onClick={async () => {
              await fetch(`${AGENT_BASE}/auth/logout`, { method: "POST", credentials: "same-origin" }).catch(() => undefined);
              onLoggedOut();
            }}
            style={{
              background: "var(--bg)", border: "1px solid var(--border2)", borderRadius: 3, padding: "5px 12px",
              cursor: "pointer", color: "var(--text2)", fontSize: 11, fontFamily: "'IBM Plex Mono', monospace",
            }}
          >Log out</button>
          <button
            onClick={fetchMetrics}
            style={{
              background: "var(--bg3)", border: "1px solid var(--border2)",
              borderRadius: 3, padding: "5px 12px", cursor: "pointer",
              color: "var(--text2)", fontSize: 11,
              fontFamily: "'IBM Plex Mono', monospace",
            }}
          >⟳ Refresh</button>
        </div>
      </header>

      {error && (
        <div style={{
          background: "rgba(255,68,85,0.1)", border: "1px solid var(--red2)",
          padding: "10px 24px", fontSize: 12, color: "var(--red)",
        }}>
          ⚠ {error} — make sure prometheus-mcp is running at {MCP_BASE}
        </div>
      )}

      <div style={{ padding: "24px", maxWidth: 1400, margin: "0 auto" }}>

        {/* System label */}
        <div style={{
          fontSize: 10, color: "var(--text3)", letterSpacing: 3,
          textTransform: "uppercase", marginBottom: 20,
          display: "flex", alignItems: "center", gap: 12,
        }}>
          <span>{productInfo.name} · {productInfo.job} · Kind/k8s</span>
          <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
          <span>Prometheus · Ops Agent (MCP)</span>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 380px", gap: 24, alignItems: "start" }}>

          {/* Left: metrics */}
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>

            {/* Metric cards row */}
            {loading ? (
              <div style={{ display: "flex", justifyContent: "center", padding: 60 }}>
                <div style={{
                  width: 32, height: 32, border: "2px solid var(--border2)",
                  borderTop: "2px solid var(--amber)", borderRadius: "50%",
                  animation: "spin 0.8s linear infinite",
                }} />
              </div>
            ) : (
              <>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16 }}>
                  <MetricCard
                    title={summary?.search_rate?.label || "Request Rate"}
                    value={summary?.search_rate?.value}
                    unit="req/min"
                    status={summary?.search_rate?.value > 0 ? "healthy" : "unknown"}
                    detail={summary?.search_rate?.description}
                    delay={0}
                  />
                  <MetricCard
                    title={summary?.latency?.label ? `Avg ${summary.latency.label}` : "Avg Latency"}
                    value={summary?.latency?.avg_ms}
                    unit="ms"
                    status={summary?.latency?.status}
                    detail={summary?.latency?.description}
                    delay={60}
                  />
                  <MetricCard
                    title="Error Rate"
                    value={summary?.error_rate?.value}
                    unit="%"
                    status={summary?.error_rate?.status}
                    detail={summary?.error_rate?.description}
                    delay={120}
                  />
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                  <PodHealthCard pods={summary?.pod_health?.pods} delay={180} />

                  {/* Throughput trend */}
                  <div className="metric-card" style={{
                    background: "var(--bg2)", border: "1px solid var(--border)",
                    borderTop: "2px solid var(--amber)", borderRadius: 4,
                    padding: "20px 24px", animationDelay: "240ms",
                  }}>
                    <div style={{ fontSize: 10, color: "var(--text3)", letterSpacing: 2, marginBottom: 12, textTransform: "uppercase" }}>
                      Throughput · 30m
                    </div>
                    <ThroughputSparkline points={trend} />
                    <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8 }}>
                      <span style={{ fontSize: 10, color: "var(--text3)" }}>30m ago</span>
                      <span style={{ fontSize: 10, color: "var(--text3)" }}>now</span>
                    </div>
                  </div>
                </div>

                {/* Raw metrics strip */}
                <div style={{
                  background: "var(--bg2)", border: "1px solid var(--border)",
                  borderRadius: 4, padding: "14px 20px",
                  display: "flex", gap: 32, flexWrap: "wrap",
                }}>
                  <div style={{ fontSize: 10, color: "var(--text3)", letterSpacing: 2, textTransform: "uppercase", alignSelf: "center", marginRight: 8 }}>
                    Raw
                  </div>
                  {[
                    { label: "pods up", value: `${summary?.pod_health?.up}/${summary?.pod_health?.total}` },
                    { label: "max latency", value: summary?.latency?.max_ms ? `${summary.latency.max_ms}ms` : "N/A" },
                    { label: "service", value: productInfo.job },
                    { label: "trend pts", value: trend.length },
                  ].map(item => (
                    <div key={item.label} style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
                      <span style={{ fontSize: 10, color: "var(--text3)", letterSpacing: 1 }}>{item.label}</span>
                      <span style={{ fontSize: 13, color: "var(--cyan)", fontWeight: 500 }}>{item.value}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Right: chat */}
          <div style={{ height: "calc(100vh - 140px)", position: "sticky", top: 76 }}>
            <ChatPanel summary={summary} trendPoints={trend} product={product} onLoggedOut={onLoggedOut} />
          </div>
        </div>
      </div>
    </>
  );
}
