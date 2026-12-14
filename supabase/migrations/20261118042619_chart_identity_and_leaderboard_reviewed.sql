-- =========================================================
-- GCS Arcade Ranking
-- Migration 1: Chart identity and leaderboard
-- Part 1: Chart tables and historical data backfill
-- =========================================================

-- ---------------------------------------------------------
-- 1. Create charts
-- ---------------------------------------------------------

CREATE TABLE public.charts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    game public.game_code NOT NULL,

    song_title text NOT NULL
        CHECK (
            char_length(btrim(song_title)) BETWEEN 1 AND 120
        ),

    difficulty text NOT NULL
        CHECK (
            char_length(btrim(difficulty)) BETWEEN 1 AND 32
        ),

    identity_type text NOT NULL DEFAULT 'manual'
        CHECK (
            identity_type IN ('manual', 'official', 'legacy')
        ),

    created_by uuid
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT charts_id_game_key UNIQUE (id, game)
);

COMMENT ON TABLE public.charts IS
    'Canonical chart identities for maimai DX and CHUNITHM.';

COMMENT ON COLUMN public.charts.identity_type IS
    'manual: manually created; official: official chart identity; legacy: historical submission identity.';


-- ---------------------------------------------------------
-- 2. Manual chart identity uniqueness
--    Legacy charts are intentionally excluded.
-- ---------------------------------------------------------

CREATE UNIQUE INDEX charts_manual_identity_uidx
ON public.charts (
    game,
    lower(btrim(song_title)),
    upper(btrim(difficulty))
)
WHERE identity_type = 'manual';


-- ---------------------------------------------------------
-- 3. Create chart_external_ids
-- ---------------------------------------------------------

CREATE TABLE public.chart_external_ids (
    chart_id uuid NOT NULL,
    game public.game_code NOT NULL,

    provider text NOT NULL
        CHECK (provider IN ('waterfish', 'lxns')),

    external_chart_id text NOT NULL
        CHECK (char_length(btrim(external_chart_id)) > 0),

    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT chart_external_ids_pkey
        PRIMARY KEY (provider, game, external_chart_id),

    CONSTRAINT chart_external_ids_chart_fk
        FOREIGN KEY (chart_id, game)
        REFERENCES public.charts (id, game)
        ON DELETE CASCADE
);

COMMENT ON TABLE public.chart_external_ids IS
    'External chart identifiers mapped to canonical chart identities.';


-- ---------------------------------------------------------
-- 4. Add chart_id to score_submissions
-- ---------------------------------------------------------

ALTER TABLE public.score_submissions
ADD COLUMN chart_id uuid;


-- ---------------------------------------------------------
-- 5. Build a deterministic mapping for historical records
--
--    Every historical submission gets its own chart UUID.
--    No automatic merging by song title or difficulty.
-- ---------------------------------------------------------

CREATE TEMP TABLE _chart_backfill_map (
    submission_id uuid PRIMARY KEY,
    chart_id uuid NOT NULL UNIQUE
) ON COMMIT DROP;

INSERT INTO _chart_backfill_map (
    submission_id,
    chart_id
)
SELECT
    ss.id,
    gen_random_uuid()
FROM public.score_submissions AS ss;


-- ---------------------------------------------------------
-- 6. Create one legacy chart per historical submission
-- ---------------------------------------------------------

INSERT INTO public.charts (
    id,
    game,
    song_title,
    difficulty,
    identity_type,
    created_by,
    created_at
)
SELECT
    mapping.chart_id,
    ss.game,
    ss.song_title,
    ss.difficulty,
    'legacy',
    ss.user_id,
    ss.created_at
FROM public.score_submissions AS ss
JOIN _chart_backfill_map AS mapping
    ON mapping.submission_id = ss.id;


-- ---------------------------------------------------------
-- 7. Assign the generated chart UUIDs to submissions
-- ---------------------------------------------------------

UPDATE public.score_submissions AS ss
SET chart_id = mapping.chart_id
FROM _chart_backfill_map AS mapping
WHERE mapping.submission_id = ss.id;


-- ---------------------------------------------------------
-- 8. Make score_submissions.chart_id mandatory
-- ---------------------------------------------------------

ALTER TABLE public.score_submissions
ALTER COLUMN chart_id SET NOT NULL;

ALTER TABLE public.score_submissions
ADD CONSTRAINT score_submissions_chart_fk
FOREIGN KEY (chart_id, game)
REFERENCES public.charts (id, game);


-- ---------------------------------------------------------
-- 9. Add user_id and chart_id to leaderboard_entries
-- ---------------------------------------------------------

ALTER TABLE public.leaderboard_entries
ADD COLUMN user_id uuid,
ADD COLUMN chart_id uuid;


-- ---------------------------------------------------------
-- 10. Backfill leaderboard identity from source submissions
-- ---------------------------------------------------------

UPDATE public.leaderboard_entries AS le
SET
    user_id = ss.user_id,
    chart_id = ss.chart_id
FROM public.score_submissions AS ss
WHERE ss.id = le.source_submission_id;


-- ---------------------------------------------------------
-- 11. Make leaderboard identity mandatory
-- ---------------------------------------------------------

ALTER TABLE public.leaderboard_entries
ALTER COLUMN user_id SET NOT NULL,
ALTER COLUMN chart_id SET NOT NULL;


-- ---------------------------------------------------------
-- 12. Add leaderboard foreign keys and chart uniqueness
-- ---------------------------------------------------------

ALTER TABLE public.leaderboard_entries
ADD CONSTRAINT leaderboard_entries_user_fk
FOREIGN KEY (user_id)
REFERENCES auth.users (id)
ON DELETE CASCADE;

ALTER TABLE public.leaderboard_entries
ADD CONSTRAINT leaderboard_entries_chart_fk
FOREIGN KEY (chart_id, game)
REFERENCES public.charts (id, game);

CREATE UNIQUE INDEX leaderboard_entries_user_game_chart_uidx
ON public.leaderboard_entries (user_id, game, chart_id);
-- =========================================================
-- Part 2: Chart requests and access control
-- =========================================================

-- ---------------------------------------------------------
-- 13. Create chart_requests
-- ---------------------------------------------------------

CREATE TABLE public.chart_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id uuid NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    game public.game_code NOT NULL,

    song_title text NOT NULL
        CHECK (
            char_length(btrim(song_title)) BETWEEN 1 AND 120
        ),

    difficulty text NOT NULL
        CHECK (
            char_length(btrim(difficulty)) BETWEEN 1 AND 32
        ),

    chart_id uuid,

    status public.review_status NOT NULL DEFAULT 'pending',

    reviewer_id uuid
        REFERENCES auth.users(id),

    reviewer_note text,

    reviewed_at timestamptz,

    created_at timestamptz NOT NULL DEFAULT now(),

    updated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT chart_requests_chart_fk
        FOREIGN KEY (chart_id, game)
        REFERENCES public.charts(id, game),

    CONSTRAINT chart_requests_review_state_check
        CHECK (
            (
                status = 'pending'
                AND chart_id IS NULL
                AND reviewer_id IS NULL
                AND reviewed_at IS NULL
            )
            OR
            (
                status = 'approved'
                AND chart_id IS NOT NULL
                AND reviewer_id IS NOT NULL
                AND reviewed_at IS NOT NULL
            )
            OR
            (
                status = 'rejected'
                AND chart_id IS NULL
                AND reviewer_id IS NOT NULL
                AND reviewed_at IS NOT NULL
            )
        )
);

CREATE INDEX chart_requests_user_status_idx
ON public.chart_requests(user_id, status);

CREATE UNIQUE INDEX chart_requests_one_pending_per_user_idx
ON public.chart_requests(user_id)
WHERE status = 'pending';


-- ---------------------------------------------------------
-- 14. Updated-at trigger
-- ---------------------------------------------------------

CREATE TRIGGER chart_requests_set_updated_at
BEFORE UPDATE ON public.chart_requests
FOR EACH ROW
EXECUTE FUNCTION private.touch_updated_at();


-- ---------------------------------------------------------
-- 15. Enable RLS
-- ---------------------------------------------------------

ALTER TABLE public.charts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chart_external_ids ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chart_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON FUNCTION private.is_staff()
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION private.is_staff()
TO authenticated;




-- ---------------------------------------------------------
-- 16. Charts: public read only
-- ---------------------------------------------------------

CREATE POLICY "Charts are publicly readable"
ON public.charts
FOR SELECT
TO anon, authenticated
USING (true);


-- ---------------------------------------------------------
-- 17. Chart requests: users can read their own requests
-- ---------------------------------------------------------

CREATE POLICY "Users can read their own chart requests"
ON public.chart_requests
FOR SELECT
TO authenticated
USING (
    (SELECT auth.uid()) = user_id
);


-- ---------------------------------------------------------
-- 18. Chart requests: staff can read all requests
-- ---------------------------------------------------------

CREATE POLICY "Staff can read chart requests"
ON public.chart_requests
FOR SELECT
TO authenticated
USING (
    (SELECT private.is_staff())
);


-- ---------------------------------------------------------
-- 19. Chart requests: verified students can submit
-- ---------------------------------------------------------

CREATE POLICY "Verified students can submit chart requests"
ON public.chart_requests
FOR INSERT
TO authenticated
WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND status = 'pending'
    AND chart_id IS NULL
    AND reviewer_id IS NULL
    AND reviewed_at IS NULL
    AND EXISTS (
        SELECT 1
        FROM public.profiles AS p
        WHERE p.user_id = (SELECT auth.uid())
          AND p.account_status = 'active'
          AND p.student_verification_status = 'verified'
          AND char_length(btrim(p.class_name)) > 0
    )
);


-- ---------------------------------------------------------
-- 20. Explicit table privileges
-- ---------------------------------------------------------

REVOKE ALL ON TABLE public.charts
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.charts
TO anon, authenticated;


REVOKE ALL ON TABLE public.chart_external_ids
FROM PUBLIC, anon, authenticated;


REVOKE ALL ON TABLE public.chart_requests
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT ON TABLE public.chart_requests
TO authenticated;


-- ---------------------------------------------------------
-- End of Part 2
-- ---------------------------------------------------------
-- =========================================================
-- Part 3: Leaderboard rebuild functions and triggers
-- =========================================================

-- ---------------------------------------------------------
-- 21. Rebuild leaderboard for one player and one game
-- ---------------------------------------------------------

CREATE OR REPLACE FUNCTION private.refresh_leaderboard_for_player(
    p_user_id uuid,
    p_game public.game_code
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_lock_key bigint;
BEGIN
    -- Serialize rebuilds for the same player and game.
    v_lock_key := pg_catalog.hashtextextended(
        p_user_id::text || ':' || p_game::text,
        0
    );

    PERFORM pg_catalog.pg_advisory_xact_lock(v_lock_key);

    -- Remove the player's existing entries for this game.
    DELETE FROM public.leaderboard_entries AS le
    WHERE le.user_id = p_user_id
      AND le.game = p_game;

    -- Only active, verified students with a non-empty class
    -- can appear on the leaderboard.
    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles AS p
        WHERE p.user_id = p_user_id
          AND p.account_status = 'active'
          AND p.student_verification_status = 'verified'
          AND pg_catalog.char_length(
              pg_catalog.btrim(p.class_name)
          ) > 0
    ) THEN
        RETURN;
    END IF;

    -- Select the latest approved submission for each chart.
    INSERT INTO public.leaderboard_entries (
        source_submission_id,
        user_id,
        chart_id,
        game,
        display_name,
        song_title,
        difficulty,
        score,
        rating,
        achieved_on
    )
    SELECT
        ranked.id,
        ranked.user_id,
        ranked.chart_id,
        ranked.game,
        p.display_name,
        ranked.song_title,
        ranked.difficulty,
        ranked.score,
        ranked.rating,
        ranked.achieved_on
    FROM (
        SELECT
            ss.id,
            ss.user_id,
            ss.chart_id,
            ss.game,
            ss.song_title,
            ss.difficulty,
            ss.score,
            ss.rating,
            ss.achieved_on,
            pg_catalog.row_number() OVER (
                PARTITION BY ss.chart_id
                ORDER BY
                    ss.reviewed_at DESC NULLS LAST,
                    ss.created_at DESC,
                    ss.id DESC
            ) AS row_num
        FROM public.score_submissions AS ss
        WHERE ss.user_id = p_user_id
          AND ss.game = p_game
          AND ss.status = 'approved'
    ) AS ranked
    JOIN public.profiles AS p
      ON p.user_id = ranked.user_id
    WHERE ranked.row_num = 1;

END;
$function$;


-- ---------------------------------------------------------
-- 22. Rebuild after score submission changes
-- ---------------------------------------------------------

CREATE OR REPLACE FUNCTION private.refresh_leaderboard_after_score_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF TG_OP = 'DELETE' THEN
        PERFORM private.refresh_leaderboard_for_player(
            OLD.user_id,
            OLD.game
        );

        RETURN OLD;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        -- If ownership or game changed, rebuild the old group.
        IF OLD.user_id IS DISTINCT FROM NEW.user_id
           OR OLD.game IS DISTINCT FROM NEW.game THEN

            PERFORM private.refresh_leaderboard_for_player(
                OLD.user_id,
                OLD.game
            );
        END IF;
    END IF;

    PERFORM private.refresh_leaderboard_for_player(
        NEW.user_id,
        NEW.game
    );

    RETURN NEW;
END;
$function$;


-- ---------------------------------------------------------
-- 23. Rebuild after profile changes
-- ---------------------------------------------------------

CREATE OR REPLACE FUNCTION private.refresh_leaderboard_after_profile_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    PERFORM private.refresh_leaderboard_for_player(
        NEW.user_id,
        'maimai_dx'::public.game_code
    );

    PERFORM private.refresh_leaderboard_for_player(
        NEW.user_id,
        'chunithm'::public.game_code
    );

    RETURN NEW;
END;
$function$;


-- ---------------------------------------------------------
-- 24. Replace score submission trigger
-- ---------------------------------------------------------

DROP TRIGGER IF EXISTS score_submission_syncs_leaderboard
ON public.score_submissions;

CREATE TRIGGER score_submission_syncs_leaderboard
AFTER INSERT OR UPDATE OR DELETE
ON public.score_submissions
FOR EACH ROW
EXECUTE FUNCTION private.refresh_leaderboard_after_score_change();


-- ---------------------------------------------------------
-- 25. Replace profile leaderboard trigger
-- ---------------------------------------------------------

DROP TRIGGER IF EXISTS profile_syncs_leaderboard
ON public.profiles;

CREATE TRIGGER profile_syncs_leaderboard
AFTER UPDATE OF
    display_name,
    account_status,
    student_verification_status,
    class_name
ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION private.refresh_leaderboard_after_profile_change();


-- ---------------------------------------------------------
-- End of Part 3
-- ---------------------------------------------------------
-- =========================================================
-- ---------------------------------------------------------
-- Restrict direct execution of internal leaderboard functions
-- ---------------------------------------------------------

REVOKE ALL ON FUNCTION private.refresh_leaderboard_for_player(uuid, public.game_code)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION private.refresh_leaderboard_after_score_change()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION private.refresh_leaderboard_after_profile_change()
FROM PUBLIC, anon, authenticated;

-- Part 4: Score review and submission permissions
-- =========================================================

-- ---------------------------------------------------------
-- 26. Replace score review function
-- ---------------------------------------------------------

CREATE OR REPLACE FUNCTION public.review_score_submission(
    p_submission_id uuid,
    p_decision text,
    p_review_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_user_id uuid;
    v_game public.game_code;
    v_status public.review_status;
    v_reviewer_id uuid;
BEGIN
    v_reviewer_id := auth.uid();

    IF v_reviewer_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF NOT private.is_staff() THEN
        RAISE EXCEPTION 'Staff permission required';
    END IF;

    IF p_decision IS NULL OR p_decision NOT IN ('approve', 'reject') THEN
        RAISE EXCEPTION 'Invalid review decision';
    END IF;

    SELECT
        ss.user_id,
        ss.game,
        ss.status
    INTO
        v_user_id,
        v_game,
        v_status
    FROM public.score_submissions AS ss
    WHERE ss.id = p_submission_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Submission not found';
    END IF;

    IF v_status <> 'pending' THEN
        RAISE EXCEPTION 'Submission has already been reviewed';
    END IF;

    IF p_decision = 'approve' THEN
        IF NOT EXISTS (
            SELECT 1
            FROM public.profiles AS p
            WHERE p.user_id = v_user_id
              AND p.account_status = 'active'
              AND p.student_verification_status = 'verified'
              AND pg_catalog.char_length(
                  pg_catalog.btrim(p.class_name)
              ) > 0
        ) THEN
            RAISE EXCEPTION 'Student profile is not eligible';
        END IF;

        UPDATE public.score_submissions
        SET
            status = 'approved',
            reviewer_id = v_reviewer_id,
            reviewer_note = p_review_note,
            reviewed_at = pg_catalog.now()
        WHERE id = p_submission_id;

    ELSE
        UPDATE public.score_submissions
        SET
            status = 'rejected',
            reviewer_id = v_reviewer_id,
            reviewer_note = p_review_note,
            reviewed_at = pg_catalog.now()
        WHERE id = p_submission_id;
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'success', true,
        'decision', p_decision,
        'submission_id', p_submission_id
    );
END;
$function$;


-- ---------------------------------------------------------
-- 27. Restrict review function execution
-- ---------------------------------------------------------

REVOKE ALL ON FUNCTION public.review_score_submission(
    uuid,
    text,
    text
)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.review_score_submission(
    uuid,
    text,
    text
)
TO authenticated;


-- ---------------------------------------------------------
-- 28. Replace score submission INSERT policy
-- ---------------------------------------------------------

DROP POLICY IF EXISTS
    "Verified active users can submit pending scores"
ON public.score_submissions;

DROP POLICY IF EXISTS
    "Users can submit their own pending scores"
ON public.score_submissions;

CREATE POLICY "Users can submit their own pending scores"
ON public.score_submissions
FOR INSERT
TO authenticated
WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND status = 'pending'
    AND reviewer_id IS NULL
    AND reviewed_at IS NULL
    AND EXISTS (
        SELECT 1
        FROM public.profiles AS p
        WHERE p.user_id = (SELECT auth.uid())
          AND p.account_status = 'active'
          AND p.student_verification_status = 'verified'
          AND pg_catalog.char_length(
              pg_catalog.btrim(p.class_name)
          ) > 0
    )
);


-- ---------------------------------------------------------
DROP POLICY IF EXISTS
    "Staff can review score submissions"
ON public.score_submissions;

-- End of Part 4
-- ---------------------------------------------------------
-- =========================================================
-- Part 5: Official charts, chart request review and merging
-- =========================================================

-- ---------------------------------------------------------
-- 29. Create official charts (service_role only)
-- ---------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_official_chart(
    p_game public.game_code,
    p_song_title text,
    p_difficulty text,
    p_provider text DEFAULT NULL,
    p_external_chart_id text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_chart_id uuid;
BEGIN
    IF pg_catalog.char_length(pg_catalog.btrim(p_song_title)) NOT BETWEEN 1 AND 120
       OR pg_catalog.char_length(pg_catalog.btrim(p_difficulty)) NOT BETWEEN 1 AND 32 THEN
        RAISE EXCEPTION 'Invalid chart title or difficulty';
    END IF;

    IF (p_provider IS NULL) <> (p_external_chart_id IS NULL) THEN
        RAISE EXCEPTION 'Provider and external chart ID must be supplied together';
    END IF;

    INSERT INTO public.charts (
        game,
        song_title,
        difficulty,
        identity_type
    )
    VALUES (
        p_game,
        pg_catalog.btrim(p_song_title),
        pg_catalog.btrim(p_difficulty),
        'official'
    )
    RETURNING id INTO v_chart_id;

    IF p_provider IS NOT NULL THEN
        INSERT INTO public.chart_external_ids (
            chart_id,
            game,
            provider,
            external_chart_id
        )
        VALUES (
            v_chart_id,
            p_game,
            p_provider,
            pg_catalog.btrim(p_external_chart_id)
        );
    END IF;

    RETURN v_chart_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_official_chart(
    public.game_code,
    text,
    text,
    text,
    text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_official_chart(
    public.game_code,
    text,
    text,
    text,
    text
) TO service_role;


-- ---------------------------------------------------------
-- 30. Review chart requests (administrator only)
-- ---------------------------------------------------------

CREATE OR REPLACE FUNCTION public.review_chart_request(
    p_request_id uuid,
    p_decision text,
    p_chart_id uuid DEFAULT NULL,
    p_create_manual boolean DEFAULT false,
    p_review_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_reviewer_id uuid;
    v_game public.game_code;
    v_song_title text;
    v_difficulty text;
    v_status public.review_status;
    v_chart_id uuid;
    v_lock_key bigint;
BEGIN
    v_reviewer_id := auth.uid();

    IF v_reviewer_id IS NULL OR NOT private.is_staff() THEN
        RAISE EXCEPTION 'Staff permission required';
    END IF;

    IF p_decision IS NULL OR p_decision NOT IN ('approve', 'reject') THEN
        RAISE EXCEPTION 'Invalid review decision';
    END IF;

    IF p_decision = 'reject'
       AND (p_chart_id IS NOT NULL OR p_create_manual) THEN
        RAISE EXCEPTION 'Rejected requests cannot be mapped to a chart';
    END IF;

    IF p_chart_id IS NOT NULL AND p_create_manual THEN
        RAISE EXCEPTION 'Choose an existing chart or create a manual chart, not both';
    END IF;

    SELECT
        cr.game,
        cr.song_title,
        cr.difficulty,
        cr.status
    INTO
        v_game,
        v_song_title,
        v_difficulty,
        v_status
    FROM public.chart_requests AS cr
    WHERE cr.id = p_request_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Chart request not found';
    END IF;

    IF v_status <> 'pending' THEN
        RAISE EXCEPTION 'Chart request has already been reviewed';
    END IF;

    IF p_decision = 'approve' THEN
        IF p_chart_id IS NOT NULL THEN
            PERFORM 1
            FROM public.charts AS c
            WHERE c.id = p_chart_id
              AND c.game = v_game
              AND c.identity_type IN ('official', 'manual');

            IF NOT FOUND THEN
                RAISE EXCEPTION 'Selected chart does not exist or belongs to another game';
            END IF;

            v_chart_id := p_chart_id;

        ELSIF p_create_manual THEN
            -- Serialize creation of the same normalized manual identity.
            v_lock_key := pg_catalog.hashtextextended(
                v_game::text || ':' ||
                pg_catalog.lower(pg_catalog.btrim(v_song_title)) || ':' ||
                pg_catalog.upper(pg_catalog.btrim(v_difficulty)),
                0
            );

            PERFORM pg_catalog.pg_advisory_xact_lock(v_lock_key);

            SELECT c.id
            INTO v_chart_id
            FROM public.charts AS c
            WHERE c.game = v_game
              AND c.identity_type = 'manual'
              AND pg_catalog.lower(pg_catalog.btrim(c.song_title)) =
                  pg_catalog.lower(pg_catalog.btrim(v_song_title))
              AND pg_catalog.upper(pg_catalog.btrim(c.difficulty)) =
                  pg_catalog.upper(pg_catalog.btrim(v_difficulty))
            LIMIT 1;

            IF v_chart_id IS NULL THEN
                INSERT INTO public.charts (
                    game,
                    song_title,
                    difficulty,
                    identity_type,
                    created_by
                )
                VALUES (
                    v_game,
                    pg_catalog.btrim(v_song_title),
                    pg_catalog.btrim(v_difficulty),
                    'manual',
                    v_reviewer_id
                )
                RETURNING id INTO v_chart_id;
            END IF;

        ELSE
            RAISE EXCEPTION 'Approval requires an existing chart or manual chart creation';
        END IF;

        UPDATE public.chart_requests
        SET
            status = 'approved',
            chart_id = v_chart_id,
            reviewer_id = v_reviewer_id,
            reviewer_note = p_review_note,
            reviewed_at = pg_catalog.now()
        WHERE id = p_request_id;

    ELSE
        UPDATE public.chart_requests
        SET
            status = 'rejected',
            chart_id = NULL,
            reviewer_id = v_reviewer_id,
            reviewer_note = p_review_note,
            reviewed_at = pg_catalog.now()
        WHERE id = p_request_id;
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'success', true,
        'decision', p_decision,
        'request_id', p_request_id,
        'chart_id', v_chart_id
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.review_chart_request(
    uuid,
    text,
    uuid,
    boolean,
    text
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.review_chart_request(
    uuid,
    text,
    uuid,
    boolean,
    text
) TO authenticated;


-- ---------------------------------------------------------
-- 31. Merge duplicate charts (administrator only)
-- ---------------------------------------------------------

CREATE OR REPLACE FUNCTION public.merge_charts(
    p_canonical_chart_id uuid,
    p_duplicate_chart_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_reviewer_id uuid;
    v_canonical_game public.game_code;
    v_duplicate_game public.game_code;
    v_lock_key bigint;
    v_submission_count integer;
    v_external_id_count integer;
    v_request_count integer;
BEGIN
    v_reviewer_id := auth.uid();

    IF v_reviewer_id IS NULL OR NOT public.is_admin() THEN
        RAISE EXCEPTION 'Administrator permission required';
    END IF;

    IF p_canonical_chart_id IS NULL
       OR p_duplicate_chart_id IS NULL
       OR p_canonical_chart_id = p_duplicate_chart_id THEN
        RAISE EXCEPTION 'Two different chart IDs are required';
    END IF;

    -- Serialize merges involving this pair of chart IDs.
    v_lock_key := pg_catalog.hashtextextended(
        LEAST(p_canonical_chart_id::text, p_duplicate_chart_id::text) ||
        ':' ||
        GREATEST(p_canonical_chart_id::text, p_duplicate_chart_id::text),
        0
    );

    PERFORM pg_catalog.pg_advisory_xact_lock(v_lock_key);

    SELECT c.game
    INTO v_canonical_game
    FROM public.charts AS c
    WHERE c.id = p_canonical_chart_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Canonical chart not found';
    END IF;

    SELECT c.game
    INTO v_duplicate_game
    FROM public.charts AS c
    WHERE c.id = p_duplicate_chart_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Duplicate chart not found';
    END IF;

    IF v_canonical_game <> v_duplicate_game THEN
        RAISE EXCEPTION 'Charts from different games cannot be merged';
    END IF;

    -- If both charts already have the same external ID,
    -- keep the canonical mapping and remove the duplicate mapping.
    DELETE FROM public.chart_external_ids AS duplicate_id
    WHERE duplicate_id.chart_id = p_duplicate_chart_id
      AND EXISTS (
          SELECT 1
          FROM public.chart_external_ids AS canonical_id
          WHERE canonical_id.chart_id = p_canonical_chart_id
            AND canonical_id.provider = duplicate_id.provider
            AND canonical_id.game = duplicate_id.game
            AND canonical_id.external_chart_id = duplicate_id.external_chart_id
      );

    -- Move remaining external IDs to the canonical chart.
    UPDATE public.chart_external_ids
    SET chart_id = p_canonical_chart_id
    WHERE chart_id = p_duplicate_chart_id;

    GET DIAGNOSTICS v_external_id_count = ROW_COUNT;

    -- Move all historical submissions.
    -- The score trigger rebuilds affected player/game leaderboards.
    UPDATE public.score_submissions
    SET chart_id = p_canonical_chart_id
    WHERE chart_id = p_duplicate_chart_id;

    GET DIAGNOSTICS v_submission_count = ROW_COUNT;

    -- Move chart requests as well.
    UPDATE public.chart_requests
    SET chart_id = p_canonical_chart_id
    WHERE chart_id = p_duplicate_chart_id;

    GET DIAGNOSTICS v_request_count = ROW_COUNT;

    -- The duplicate is now no longer referenced.
    DELETE FROM public.charts
    WHERE id = p_duplicate_chart_id;

    RETURN pg_catalog.jsonb_build_object(
        'success', true,
        'canonical_chart_id', p_canonical_chart_id,
        'deleted_chart_id', p_duplicate_chart_id,
        'moved_submissions', v_submission_count,
        'moved_external_ids', v_external_id_count,
        'moved_requests', v_request_count
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.merge_charts(
    uuid,
    uuid
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.merge_charts(
    uuid,
    uuid
) TO authenticated;


-- ---------------------------------------------------------
-- End of Part 5
-- ---------------------------------------------------------
-- =========================================================
-- Part 6: Indexes, public leaderboard access and finalization
-- =========================================================

-- ---------------------------------------------------------
-- 32. Optimize latest approved submission lookup
-- ---------------------------------------------------------

CREATE INDEX score_submissions_chart_latest_idx
ON public.score_submissions (
    user_id,
    game,
    chart_id,
    reviewed_at DESC,
    created_at DESC,
    id DESC
)
WHERE status = 'approved';


-- ---------------------------------------------------------
-- 33. Optimize external chart ID lookup by chart
-- ---------------------------------------------------------

CREATE INDEX chart_external_ids_chart_idx
ON public.chart_external_ids (chart_id);


-- ---------------------------------------------------------
-- 34. Restrict leaderboard table-level privileges
-- ---------------------------------------------------------

-- Keep the public leaderboard readable, subject to column-level privileges.
ALTER TABLE public.leaderboard_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read the safe leaderboard projection"
ON public.leaderboard_entries;

CREATE POLICY "Anyone can read the safe leaderboard projection"
ON public.leaderboard_entries
FOR SELECT
TO anon, authenticated
USING (true);

REVOKE ALL PRIVILEGES
ON TABLE public.leaderboard_entries
FROM PUBLIC, anon, authenticated;


-- Remove any previous column-level SELECT grants first.
REVOKE SELECT (
    id,
    source_submission_id,
    user_id,
    chart_id,
    game,
    display_name,
    song_title,
    difficulty,
    score,
    rating,
    achieved_on,
    published_at,
    updated_at,
    avatar_url
)
ON TABLE public.leaderboard_entries
FROM PUBLIC, anon, authenticated;


-- ---------------------------------------------------------
-- 35. Grant only public leaderboard columns
-- ---------------------------------------------------------

GRANT SELECT (
    id,
    game,
    display_name,
    song_title,
    difficulty,
    score,
    rating,
    achieved_on,
    published_at,
    updated_at,
    avatar_url
)
ON TABLE public.leaderboard_entries
TO anon, authenticated;


-- ---------------------------------------------------------
-- 36. Document internal leaderboard fields
-- ---------------------------------------------------------

COMMENT ON COLUMN public.leaderboard_entries.user_id IS
    'Internal owner reference. Never expose through the public Data API.';

COMMENT ON COLUMN public.leaderboard_entries.chart_id IS
    'Internal canonical chart reference. Never expose through the public Data API.';

COMMENT ON COLUMN public.leaderboard_entries.source_submission_id IS
    'Internal source submission reference. Never expose through the public Data API.';


-- ---------------------------------------------------------
-- 37. Migration complete
-- ---------------------------------------------------------

COMMENT ON TABLE public.chart_requests IS
    'Student chart requests reviewed by administrators.';

-- =========================================================
-- End of migration
-- =========================================================
