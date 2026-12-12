-- Where each clinic is, found from its address by OpenStreetMap when the
-- clinic saves it (src/modules/geo/geocode.ts). Null when not found: the
-- clinic still shows on the public list, only without a distance.
ALTER TABLE "clinics" ADD COLUMN "latitude" double precision;--> statement-breakpoint
ALTER TABLE "clinics" ADD COLUMN "longitude" double precision;--> statement-breakpoint
ALTER TABLE "clinics" ADD CONSTRAINT "clinics_location_check" CHECK (("clinics"."latitude" is null and "clinics"."longitude" is null) or ("clinics"."latitude" between -90 and 90 and "clinics"."longitude" between -180 and 180));--> statement-breakpoint
GRANT UPDATE (latitude, longitude) ON clinics TO app_panel;--> statement-breakpoint

-- The public list (/clinicas) now also gives the address, for the search,
-- and the location, for "perto de mim". Both are public: the clinic's own
-- page shows the address. The distance is worked out in the visitor's
-- browser, so her location never reaches the server.
DROP FUNCTION client_public_clinics();--> statement-breakpoint
CREATE FUNCTION client_public_clinics()
RETURNS TABLE (
  slug text,
  name text,
  area_label text,
  has_photo boolean,
  cover_photo_id uuid,
  address text,
  latitude double precision,
  longitude double precision
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT c.slug, coalesce(c.display_name, c.name), c.area_label,
         c.owner_photo_media_id IS NOT NULL,
         (SELECT ph.id FROM clinic_photos ph
           WHERE ph.clinic_id = c.id
           ORDER BY ph.position, ph.created_at, ph.id LIMIT 1),
         c.address, c.latitude, c.longitude
  FROM clinics c
  WHERE c.is_active AND c.online_booking_enabled
  ORDER BY coalesce(c.display_name, c.name), c.slug
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION client_public_clinics() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION client_public_clinics() TO app_client;
