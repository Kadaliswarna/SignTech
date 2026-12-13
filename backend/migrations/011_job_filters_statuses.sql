-- Run after 010_educator_portal.sql.
-- Adds Interview Scheduled and Selected statuses for job application tracking.

alter type app_status add value if not exists 'interview_scheduled';
alter type app_status add value if not exists 'selected';
