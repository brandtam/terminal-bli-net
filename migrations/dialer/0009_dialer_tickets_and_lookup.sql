-- Additive so databases that ran either draft migration retain their data.
CREATE TABLE IF NOT EXISTS socket_tickets (
	ticket_hash TEXT PRIMARY KEY,
	session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
	board TEXT NOT NULL,
	expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_socket_tickets_session ON socket_tickets(session_hash);
CREATE INDEX IF NOT EXISTS idx_socket_tickets_expiry ON socket_tickets(expires_at);

-- The nightly R2 reconciliation looks up one listing page at a time.
CREATE INDEX IF NOT EXISTS idx_files_r2_key ON files(r2_key) WHERE r2_key IS NOT NULL;
