-- When the issue entered its current status. NULL for issues last changed before this was
-- tracked; archiving old done issues falls back to updated_at for those.
ALTER TABLE issues ADD COLUMN status_changed_at timestamptz;
