-- Dec 5: an index for post_views.viewer_id, the one foreign key without one (found by the database security tests).
-- It speeds up removing a member's view records when their account is deleted. No change to what anyone can see or do.
-- Safe to run more than once.

create index if not exists post_views_viewer on post_views (viewer_id);
