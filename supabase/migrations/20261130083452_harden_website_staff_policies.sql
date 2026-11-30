-- Reuse the established active, non-anonymous staff guard. No client membership policy changes.
alter policy "Admins manage booking change requests" on public."booking_change_requests" using (private.has_backoffice_role(array['admin'::text])) with check (private.has_backoffice_role(array['admin'::text]));
alter policy "Admins manage client contacts" on public."client_contacts" using (private.has_backoffice_role(array['admin'::text])) with check (private.has_backoffice_role(array['admin'::text]));
alter policy "Admins manage saved event packages" on public."client_saved_event_packages" using (private.has_backoffice_role(array['admin'::text])) with check (private.has_backoffice_role(array['admin'::text]));
alter policy "Allow admin manage clients" on public."clients" using (private.has_backoffice_role(array['admin'::text])) with check (private.has_backoffice_role(array['admin'::text]));
alter policy "Admins manage event attendees" on public."event_attendees" using (private.has_backoffice_role(array['admin'::text])) with check (private.has_backoffice_role(array['admin'::text]));
alter policy "Admins can read event feedback" on public."event_feedback" using (private.has_backoffice_role(array['admin'::text]));
alter policy "Admins manage event requests" on public."event_requests" using (private.has_backoffice_role(array['admin'::text])) with check (private.has_backoffice_role(array['admin'::text]));
alter policy "Allow admin read/write" on public."leads" using (private.has_backoffice_role(array['admin'::text])) with check (private.has_backoffice_role(array['admin'::text]));
