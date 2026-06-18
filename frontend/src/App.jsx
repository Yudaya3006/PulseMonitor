import React, { useState, useEffect } from "react";
import "./App.css";

function App() {
  const [urls, setUrls] = useState([]);
  const [newUrl, setNewUrl] = useState("");
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [loading, setLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  
  // History modal states
  const [selectedUrl, setSelectedUrl] = useState(null);
  const [historyChecks, setHistoryChecks] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Fetch status of all monitored URLs
  const fetchStatus = async (showRefreshIndicator = false) => {
    if (showRefreshIndicator) setIsRefreshing(true);
    try {
      const response = await fetch("/api/status");
      if (!response.ok) {
        throw new Error("Failed to fetch uptime statuses.");
      }
      const data = await response.json();
      setUrls(data);
      setError(null);
    } catch (err) {
      console.error(err);
      setError("Unable to connect to the backend server. Re-trying...");
    } finally {
      if (showRefreshIndicator) setIsRefreshing(false);
    }
  };

  // Run on mount and establish auto-refresh interval (every 10 seconds)
  useEffect(() => {
    fetchStatus();
    const interval = setInterval(() => {
      fetchStatus(true);
    }, 10000);

    return () => clearInterval(interval);
  }, []);

  // Handle URL registration submission
  const handleRegisterUrl = async (e) => {
    e.preventDefault();
    if (!newUrl.trim()) return;

    setLoading(true);
    setError(null);
    setSuccess(null);

    // Basic client validation
    let sanitizedUrl = newUrl.trim();
    if (!/^https?:\/\//i.test(sanitizedUrl)) {
      sanitizedUrl = "https://" + sanitizedUrl;
    }

    try {
      const response = await fetch("/api/urls", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ url: sanitizedUrl }),
      });

      let data = {};
      const contentType = response.headers.get("content-type");
      if (contentType && contentType.includes("application/json")) {
        try {
          data = await response.json();
        } catch (parseErr) {
          console.error("Failed to parse response JSON:", parseErr);
        }
      }

      if (!response.ok) {
        let errorMessage = "Failed to register URL.";
        if (data && data.detail) {
          if (Array.isArray(data.detail)) {
            errorMessage = data.detail.map(err => err.msg).join(", ");
          } else if (typeof data.detail === "string") {
            errorMessage = data.detail;
          } else {
            errorMessage = JSON.stringify(data.detail);
          }
        } else {
          errorMessage = `Server error (Status: ${response.status})`;
        }
        throw new Error(errorMessage);
      }

      setSuccess(`Successfully added "${sanitizedUrl}"!`);
      setNewUrl("");
      // Fetch latest status immediately
      fetchStatus();
    } catch (err) {
      setError(err.message || "An unexpected error occurred.");
    } finally {
      setLoading(false);
    }
  };

  // Open history log list for a URL
  const handleViewHistory = async (urlObj) => {
    setSelectedUrl(urlObj);
    setHistoryLoading(true);
    setHistoryChecks([]);
    try {
      const response = await fetch(`/api/urls/${urlObj.id}/checks`);
      
      let data = [];
      const contentType = response.headers.get("content-type");
      if (contentType && contentType.includes("application/json")) {
        try {
          data = await response.json();
        } catch (parseErr) {
          console.error("Failed to parse history response JSON:", parseErr);
        }
      }

      if (!response.ok) {
        throw new Error(data.detail || `Server returned status code ${response.status}`);
      }

      setHistoryChecks(data);
    } catch (err) {
      console.error(err);
      alert(`Failed to load health check history: ${err.message}`);
    } finally {
      setHistoryLoading(false);
    }
  };

  const closeHistoryModal = () => {
    setSelectedUrl(null);
    setHistoryChecks([]);
  };

  // Helper function to format relative timestamp
  const formatRelativeTime = (dateStr) => {
    if (!dateStr) return "Never";
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now - date;
    const diffSec = Math.floor(diffMs / 1000);

    if (diffSec < 0) return "Just now"; // Account for slight server/client drift
    if (diffSec < 5) return "Just now";
    if (diffSec < 60) return `${diffSec}s ago`;

    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;

    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;

    return date.toLocaleString();
  };

  // Calculate quick stats
  const totalMonitored = urls.length;
  const totalUp = urls.filter((u) => u.is_up === true).length;
  const totalDown = urls.filter((u) => u.is_up === false).length;
  const totalPending = urls.filter((u) => u.is_up === null).length;

  return (
    <div className="container">
      {/* Header section */}
      <header className="header">
        <div className="logo-section">
          <div className="logo-icon">
            <svg viewBox="0 0 24 24">
              <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
            </svg>
          </div>
          <h1 className="logo-title">Pulse<span>Monitor</span></h1>
        </div>
        <div className="system-status">
          <span className="status-dot"></span>
          Control Center Active
        </div>
      </header>

      {/* Stats KPI Dashboard Grid */}
      <div className="stats-grid">
        <div className="stat-card">
          <span className="stat-label">Monitored Services</span>
          <span className="stat-value text-primary">{totalMonitored}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Services Online</span>
          <span className="stat-value text-success">{totalUp}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Services Offline</span>
          <span className="stat-value text-danger">{totalDown}</span>
        </div>
        {totalPending > 0 && (
          <div className="stat-card">
            <span className="stat-label">Pending Pings</span>
            <span className="stat-value text-primary">{totalPending}</span>
          </div>
        )}
      </div>

      {/* Register URL glass card form */}
      <div className="glass-card">
        <h2 className="form-title">Monitor a New Endpoint</h2>
        {error && <div className="alert alert-danger">{error}</div>}
        {success && <div className="alert alert-success">{success}</div>}
        
        <form onSubmit={handleRegisterUrl}>
          <div className="form-group">
            <div className="form-input-wrapper">
              <input
                type="text"
                className="form-input"
                placeholder="Enter URL (e.g., example.com or http://localhost:8000)"
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                disabled={loading}
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? "Adding..." : "Add Monitor"}
            </button>
          </div>
        </form>
      </div>

      {/* Main Statuses Table List */}
      <div className="glass-card">
        <div className="section-header">
          <h2 className="section-title">Monitored Endpoints</h2>
          <div className="refresh-text">
            {isRefreshing && <div className="spinner"></div>}
            <span>Autorefreshes every 10s</span>
          </div>
        </div>

        {urls.length === 0 ? (
          <div className="empty-state">
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <h3>No endpoints configured</h3>
            <p>Enter a URL above to start monitoring its uptime.</p>
          </div>
        ) : (
          <div className="table-container">
            <table className="monitor-table">
              <thead>
                <tr>
                  <th>URL Endpoint</th>
                  <th>Uptime Status</th>
                  <th>HTTP Code</th>
                  <th>Response Time</th>
                  <th>Last Ping</th>
                  <th>History</th>
                </tr>
              </thead>
              <tbody>
                {urls.map((url) => {
                  let statusBadge = (
                    <span className="badge badge-pending">
                      <span className="badge-pulse"></span>
                      Pending
                    </span>
                  );
                  if (url.is_up === true) {
                    statusBadge = (
                      <span className="badge badge-up">
                        <span className="badge-pulse"></span>
                        Online
                      </span>
                    );
                  } else if (url.is_up === false) {
                    statusBadge = (
                      <span className="badge badge-down">
                        <span className="badge-pulse"></span>
                        Offline
                      </span>
                    );
                  }

                  const responseTimeClass = 
                    url.last_response_time_ms !== null 
                      ? url.last_response_time_ms < 300 
                        ? "ms-time fast" 
                        : "ms-time slow" 
                      : "";

                  return (
                    <tr key={url.id}>
                      <td>
                        <a href={url.url} target="_blank" rel="noopener noreferrer" className="url-link">
                          {url.url}
                        </a>
                      </td>
                      <td>{statusBadge}</td>
                      <td>
                        {url.last_status_code !== null ? (
                          <span style={{ fontWeight: 600 }}>{url.last_status_code}</span>
                        ) : (
                          <span style={{ color: "var(--text-muted)" }}>—</span>
                        )}
                      </td>
                      <td>
                        {url.last_response_time_ms !== null ? (
                          <span className={responseTimeClass}>
                            {url.last_response_time_ms} ms
                          </span>
                        ) : (
                          <span style={{ color: "var(--text-muted)" }}>—</span>
                        )}
                      </td>
                      <td>{formatRelativeTime(url.last_checked_at)}</td>
                      <td>
                        <button
                          className="btn btn-secondary btn-icon"
                          style={{ padding: "0.4rem 0.6rem", fontSize: "0.8rem" }}
                          onClick={() => handleViewHistory(url)}
                          title="View Ping Logs"
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M12 20h9" />
                            <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                          </svg>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <footer className="footer">
        <p>&copy; 2026 PulseMonitor MVP System. All rights reserved.</p>
      </footer>

      {/* History logs modal overlay */}
      {selectedUrl && (
        <div className="modal-overlay" onClick={closeHistoryModal}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Ping logs for {selectedUrl.url}</h3>
              <button className="modal-close-btn" onClick={closeHistoryModal}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
            
            <div className="modal-body">
              {historyLoading ? (
                <div style={{ display: "flex", justifyContent: "center", padding: "2rem" }}>
                  <div className="spinner" style={{ width: "32px", height: "32px", borderWidth: "3px" }}></div>
                </div>
              ) : historyChecks.length === 0 ? (
                <div style={{ textAlign: "center", color: "var(--text-secondary)", padding: "2rem" }}>
                  No ping attempts recorded yet. Pings run every 60 seconds.
                </div>
              ) : (
                <div className="history-list">
                  {historyChecks.map((check) => (
                    <div key={check.id} className="history-item">
                      <div className="history-left">
                        {check.is_up ? (
                          <span className="badge badge-up" style={{ padding: "0.15rem 0.45rem", fontSize: "0.7rem" }}>
                            Up
                          </span>
                        ) : (
                          <span className="badge badge-down" style={{ padding: "0.15rem 0.45rem", fontSize: "0.7rem" }}>
                            Down
                          </span>
                        )}
                        <span className="history-time">
                          {new Date(check.checked_at).toLocaleString()}
                        </span>
                      </div>
                      <div className="history-right">
                        <span>
                          HTTP code: <strong>{check.status_code !== null ? check.status_code : "—"}</strong>
                        </span>
                        <span>
                          Latency: <strong>{check.response_time_ms} ms</strong>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
