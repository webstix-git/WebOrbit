-- =============================================================================
-- Projects import: old comments whose author is not a WebOrbit profile (clients, people not imported yet, email
-- replies) keep the author's name in legacy_author. Such a comment has no author_id.
-- The write policies still require author_id = auth.uid(), so people in the app always write as themselves.
-- =============================================================================

alter table public.deliverable_comments alter column author_id drop not null;
alter table public.deliverable_comments
  add constraint deliverable_comments_author check (author_id is not null or legacy_author is not null);
