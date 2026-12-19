-- Restore PostGIS spatial indexes non-destructively (idempotent)
CREATE INDEX IF NOT EXISTS "organizations_hq_location_gix" ON "organizations" USING GIST ("hq_location");
CREATE INDEX IF NOT EXISTS "customers_location_gix" ON "customers" USING GIST ("location");
CREATE INDEX IF NOT EXISTS "visits_check_in_location_gix" ON "visits" USING GIST ("check_in_location");
CREATE INDEX IF NOT EXISTS "visits_check_out_location_gix" ON "visits" USING GIST ("check_out_location");
CREATE INDEX IF NOT EXISTS "attendance_punch_in_location_gix" ON "attendance" USING GIST ("punch_in_location");
CREATE INDEX IF NOT EXISTS "attendance_punch_out_location_gix" ON "attendance" USING GIST ("punch_out_location");
CREATE INDEX IF NOT EXISTS "gps_points_location_gix" ON "gps_points" USING GIST ("location");
