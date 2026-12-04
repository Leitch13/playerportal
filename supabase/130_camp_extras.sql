-- 130: camp extras: early drop-off and stay later (4 Dec 2026, John: "go", same day for 23 Academy).
-- Off for every camp until the academy switches it on (a price is set). Same for every academy.
-- Priced per day: a whole-camp booking pays price x camp days, a day booking pays price x days picked.
ALTER TABLE public.camps
  ADD COLUMN IF NOT EXISTS early_dropoff_time text,
  ADD COLUMN IF NOT EXISTS early_dropoff_price numeric(10,2),
  ADD COLUMN IF NOT EXISTS late_pickup_time text,
  ADD COLUMN IF NOT EXISTS late_pickup_price numeric(10,2);

ALTER TABLE public.camp_bookings
  ADD COLUMN IF NOT EXISTS early_dropoff boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS late_pickup boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS extras_amount numeric(10,2) NOT NULL DEFAULT 0;

ALTER TABLE public.camps DROP CONSTRAINT IF EXISTS camps_extras_price_check;
ALTER TABLE public.camps
  ADD CONSTRAINT camps_extras_price_check CHECK (
    (early_dropoff_price IS NULL OR early_dropoff_price >= 0) AND
    (late_pickup_price IS NULL OR late_pickup_price >= 0)
  );
