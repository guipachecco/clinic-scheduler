ALTER TABLE "clinics" ALTER COLUMN "max_advance_days" SET DEFAULT 30;--> statement-breakpoint
-- Clinics opened for the whole year by 0034 go down to 30 days too. Only new
-- online bookings are affected; appointments already made stay as they are.
UPDATE "clinics" SET "max_advance_days" = 30 WHERE "max_advance_days" > 30;
