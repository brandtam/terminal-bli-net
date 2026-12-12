CREATE TABLE socket_tickets (
	ticket_hash TEXT PRIMARY KEY,
	session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
	board TEXT NOT NULL,
	expires_at INTEGER NOT NULL
);
CREATE INDEX idx_socket_tickets_session ON socket_tickets(session_hash);
CREATE INDEX idx_socket_tickets_expiry ON socket_tickets(expires_at);
