-- 004: body weights
-- Runs once, in a transaction (so no BEGIN/COMMIT here). Never edit this file after
-- it is merged: add a new migration instead. See docs/database.md, "Migrations".

-- Daily weigh-ins for the progress screen's body weight graph. One per user per day
-- (the day in the user's time zone); logging again that day replaces it. The weight is
-- kept exactly as entered, with its unit, so 182.4 lb always shows back as 182.4 lb;
-- the API converts when the user's unit differs.
CREATE TABLE body_weights (
    user_id     INTEGER      NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    day         DATE         NOT NULL,
    weight      NUMERIC(4, 1) NOT NULL,
    unit        weight_unit  NOT NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, day),
    -- Same bounds as the API: 50-700 lb or 20-320 kg.
    CONSTRAINT body_weights_range CHECK (
        (unit = 'lb' AND weight BETWEEN 50 AND 700) OR (unit = 'kg' AND weight BETWEEN 20 AND 320)
    )
);
