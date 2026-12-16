export default function AuthModal({
  authTab,
  setAuthTab,
  authIdentifier,
  setAuthIdentifier,
  authUsername,
  setAuthUsername,
  authEmail,
  setAuthEmail,
  authPassword,
  setAuthPassword,
  authError,
  setAuthError,
  authBusy,
  onClose,
  onSubmit,
}) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{authTab === "LOGIN" ? "Sign In" : "Create Account"}</h3>
          <button type="button" className="mini-btn" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="modal-tabs">
          <button
            type="button"
            className={`stats-tab ${authTab === "LOGIN" ? "active" : ""}`}
            onClick={() => {
              setAuthTab("LOGIN");
              setAuthError("");
            }}
          >
            Login
          </button>
          <button
            type="button"
            className={`stats-tab ${authTab === "REGISTER" ? "active" : ""}`}
            onClick={() => {
              setAuthTab("REGISTER");
              setAuthError("");
            }}
          >
            Register
          </button>
        </div>

        {authError && <div className="error-banner">{authError}</div>}

        <form className="modal-form" onSubmit={onSubmit}>
          {authTab === "LOGIN" ? (
            <div className="field">
              <label>Username or Email</label>
              <input
                value={authIdentifier}
                onChange={(e) => setAuthIdentifier(e.target.value)}
                placeholder="Enter username or email"
                required
              />
            </div>
          ) : (
            <>
              <div className="field">
                <label>Username</label>
                <input
                  value={authUsername}
                  onChange={(e) => setAuthUsername(e.target.value)}
                  minLength={3}
                  maxLength={24}
                  placeholder="3–24 characters"
                  required
                />
              </div>
              <div className="field">
                <label>Email</label>
                <input
                  type="email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
                />
              </div>
            </>
          )}

          <div className="field">
            <label>Password</label>
            <input
              type="password"
              value={authPassword}
              onChange={(e) => setAuthPassword(e.target.value)}
              minLength={6}
              placeholder="Minimum 6 characters"
              required
            />
          </div>

          <button type="submit" disabled={authBusy}>
            {authBusy
              ? "Please wait..."
              : authTab === "LOGIN"
              ? "Login"
              : "Create Account"}
          </button>
        </form>
      </div>
    </div>
  );
}
