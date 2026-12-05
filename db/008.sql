ALTER TABLE issues
  DROP CONSTRAINT issues_type_check,
  ADD CONSTRAINT issues_type_check CHECK (issue_type IN ('Bug', 'Issue', 'Task', 'Sub-Task', 'Story', 'Idea'));
