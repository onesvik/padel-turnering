-- Run once in the D1 console (Workers & Pages -> D1 -> your database -> Console).
-- One row per player, tournament, group or template in a club. The club comes from which
-- CLUB_CODE_<CLUB> secret the code matched. `seq` grows with every change, so a device
-- only asks for its club's rows newer than the last seq it saw.
CREATE TABLE IF NOT EXISTS club_records (
  club    TEXT    NOT NULL,
  kind    TEXT    NOT NULL,
  id      TEXT    NOT NULL,
  data    TEXT,
  deleted INTEGER NOT NULL DEFAULT 0,
  seq     INTEGER NOT NULL,
  PRIMARY KEY (club, kind, id)
);
CREATE INDEX IF NOT EXISTS club_records_seq ON club_records (seq);
CREATE INDEX IF NOT EXISTS club_records_club_seq ON club_records (club, seq);
-- The first version used a single shared table. If you created it, it can go:
DROP TABLE IF EXISTS records;
