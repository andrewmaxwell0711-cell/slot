BEGIN;
CREATE TABLE IF NOT EXISTS cosmetic_owned (player_id TEXT NOT NULL REFERENCES players(id), skin TEXT NOT NULL, PRIMARY KEY(player_id, skin));
CREATE TABLE IF NOT EXISTS cosmetic_equipped (player_id TEXT PRIMARY KEY REFERENCES players(id), skin TEXT NOT NULL);
COMMIT;
