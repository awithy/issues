-- Comment authors are usernames from the user config; comments outlive user removal.
CREATE TABLE issue_comments (
  comment_id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  issue_id integer NOT NULL REFERENCES issues(issue_id) ON DELETE CASCADE,
  author text NOT NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX issue_comments_issue_idx ON issue_comments(issue_id);
