CREATE TABLE project_activity (
  project_id integer NOT NULL REFERENCES projects ON DELETE CASCADE,
  username text NOT NULL,
  changed_at timestamptz NOT NULL,
  PRIMARY KEY (project_id, username)
);
