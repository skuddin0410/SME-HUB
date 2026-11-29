-- Update 62 (review item 10): "Upload my existing card". The front and back photos of a member's printed card,
-- kept with their SME Hub card. Only pictures in the member's own storage folder are accepted.
alter table business_cards add column if not exists front_url text;
alter table business_cards add column if not exists back_url text;
alter table business_cards drop constraint if exists business_cards_scans_ours;
alter table business_cards add constraint business_cards_scans_ours check (
  (front_url is null or front_url like '%/storage/v1/object/public/media/' || member_id::text || '/card-%')
  and (back_url is null or back_url like '%/storage/v1/object/public/media/' || member_id::text || '/card-%')
);
