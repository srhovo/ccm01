-- Only for the dedicated CCM01 beta D1 database. Money columns store integer fen.
CREATE TABLE IF NOT EXISTS books (
 id TEXT PRIMARY KEY, recovery TEXT UNIQUE NOT NULL, rev INTEGER NOT NULL, next INTEGER NOT NULL,
 config TEXT NOT NULL, batch TEXT, updated TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS cards (
 book TEXT NOT NULL REFERENCES books(id), aid INTEGER NOT NULL, name TEXT NOT NULL,
 data TEXT NOT NULL, balance INTEGER NOT NULL CHECK(balance>=0), total INTEGER NOT NULL CHECK(total>=0),
 count INTEGER NOT NULL CHECK(count>=0), PRIMARY KEY(book,aid), UNIQUE(book,name)
);
CREATE TABLE IF NOT EXISTS events (
 book TEXT NOT NULL, aid INTEGER NOT NULL, seq INTEGER NOT NULL, data TEXT NOT NULL,
 delta INTEGER, original INTEGER, rev INTEGER NOT NULL, PRIMARY KEY(book,aid,seq),
 FOREIGN KEY(book,aid) REFERENCES cards(book,aid)
);
CREATE INDEX IF NOT EXISTS event_links ON events(book,aid,original) WHERE original IS NOT NULL;
CREATE TABLE IF NOT EXISTS sessions (
 token TEXT PRIMARY KEY, sid TEXT UNIQUE NOT NULL, book TEXT NOT NULL REFERENCES books(id),
 aid INTEGER NOT NULL, device TEXT NOT NULL, born INTEGER NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS scoped_sessions ON sessions(book,aid,expires);
CREATE TABLE IF NOT EXISTS invites (
 id TEXT PRIMARY KEY, book TEXT NOT NULL, aid INTEGER NOT NULL, ticket TEXT UNIQUE NOT NULL,
 claimant TEXT UNIQUE, words TEXT, device TEXT, state TEXT NOT NULL, expires INTEGER NOT NULL,
 FOREIGN KEY(book,aid) REFERENCES cards(book,aid)
);
CREATE INDEX IF NOT EXISTS invite_scope ON invites(book,aid,expires);
CREATE TABLE IF NOT EXISTS audit (
 book TEXT NOT NULL REFERENCES books(id), op TEXT NOT NULL, digest TEXT NOT NULL,
 rev INTEGER NOT NULL, sid TEXT NOT NULL, action TEXT NOT NULL, stamp TEXT NOT NULL,
 summary TEXT NOT NULL, PRIMARY KEY(book,op), UNIQUE(book,rev)
);
CREATE TABLE IF NOT EXISTS access_log (
 book TEXT NOT NULL, sid TEXT NOT NULL, action TEXT NOT NULL, aid INTEGER NOT NULL, stamp INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS access_scope ON access_log(book,stamp);
CREATE TABLE IF NOT EXISTS throttle (
 source TEXT NOT NULL, window INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY(source,window)
);
CREATE INDEX IF NOT EXISTS throttle_age ON throttle(window);
CREATE TABLE IF NOT EXISTS staging (
 book TEXT NOT NULL REFERENCES books(id), job TEXT NOT NULL, part INTEGER NOT NULL, digest TEXT NOT NULL,
 data TEXT NOT NULL, expires INTEGER NOT NULL, PRIMARY KEY(book,job,part)
);
CREATE INDEX IF NOT EXISTS staging_age ON staging(expires);
