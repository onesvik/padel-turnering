-- Run once in the D1 console (Workers & Pages -> D1 -> your database -> Console).
-- One row per player, tournament, group or template. `seq` grows with every change,
-- so a device only asks for rows newer than the last seq it saw.
CREATE TABLE IF NOT EXISTS records (
  kind    TEXT    NOT NULL,
  id      TEXT    NOT NULL,
  data    TEXT,
  deleted INTEGER NOT NULL DEFAULT 0,
  seq     INTEGER NOT NULL,
  PRIMARY KEY (kind, id)
);
CREATE INDEX IF NOT EXISTS records_seq ON records (seq);
