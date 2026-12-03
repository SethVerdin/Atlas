-- 005: starting weight
-- Runs once, in a transaction (so no BEGIN/COMMIT here). Never edit this file after
-- it is merged: add a new migration instead. See docs/database.md, "Migrations".

-- A weigh-in now becomes the profile weight (users.weight_kg), so the weight the user
-- started at is kept separately for the progress screen. It's set once, when "About you"
-- is first answered, and never changes after that.
ALTER TABLE users ADD COLUMN starting_weight_kg NUMERIC(5, 2)
    CHECK (starting_weight_kg >= 30 AND starting_weight_kg <= 300);

-- Until now weigh-ins never changed weight_kg, so it still holds where everyone started.
UPDATE users SET starting_weight_kg = weight_kg WHERE weight_kg IS NOT NULL;

-- Weigh-ins use the profile's limits (30-300 kg, about 67-660 lb), so every weigh-in
-- can become the profile weight.
ALTER TABLE body_weights DROP CONSTRAINT body_weights_range;
ALTER TABLE body_weights ADD CONSTRAINT body_weights_range CHECK (
    (unit = 'lb' AND weight BETWEEN 67 AND 660) OR (unit = 'kg' AND weight BETWEEN 30 AND 300)
);
