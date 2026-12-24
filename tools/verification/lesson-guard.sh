#!/usr/bin/env bash
set -euo pipefail
cat <<'SQL'
BEGIN;
SET LOCAL lc_messages='C';
REVOKE ALL ON SCHEMA public FROM PUBLIC;
CREATE ROLE ovc_host_owner NOLOGIN;
CREATE ROLE lesson_writer NOLOGIN;
GRANT USAGE ON SCHEMA public TO lesson_writer;
CREATE TABLE public.lessons(status text,starts_at timestamptz,duration_minutes int);
CREATE TABLE public.meetings(state text);
SQL
sed '/-- +goose Down/,$d' backend/migrations/00077_video_host.sql
cat <<'SQL'
ALTER TABLE public.video_host OWNER TO ovc_host_owner;
ALTER SEQUENCE public.video_activity OWNER TO ovc_host_owner;
ALTER FUNCTION public.video_host_activity() OWNER TO ovc_host_owner;
GRANT INSERT ON public.lessons TO lesson_writer;
GRANT SELECT(singleton,phase), UPDATE(singleton) ON public.video_host TO lesson_writer;
GRANT USAGE ON SEQUENCE public.video_activity TO lesson_writer;
UPDATE public.video_host SET phase='off';
CREATE FUNCTION public.ovc_hold_schedule() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE p text; t timestamptz;
BEGIN
 SELECT phase,changed_at INTO STRICT p,t FROM public.video_host WHERE singleton FOR SHARE;
 IF p='stopping' AND clock_timestamp()<t+interval '8 seconds' THEN
  RAISE EXCEPTION 'retry schedule update' USING ERRCODE='40001';
 END IF;
 RETURN NULL;
END;
$$;
ALTER FUNCTION public.ovc_hold_schedule() OWNER TO ovc_host_owner;
REVOKE ALL ON FUNCTION public.ovc_hold_schedule() FROM PUBLIC;
CREATE TRIGGER ovc_hold_schedule AFTER INSERT OR DELETE OR UPDATE OF status,starts_at,duration_minutes ON public.lessons FOR EACH ROW EXECUTE FUNCTION public.ovc_hold_schedule();
SET LOCAL ROLE lesson_writer;
DO $$
BEGIN
 INSERT INTO public.lessons VALUES('scheduled',now(),60);
 RAISE EXCEPTION 'unexpected success';
EXCEPTION WHEN insufficient_privilege THEN
 IF SQLERRM NOT LIKE '%schema public%' THEN RAISE; END IF;
 RAISE NOTICE 'reproduced % %', SQLSTATE,SQLERRM;
END $$;
RESET ROLE;
GRANT USAGE ON SCHEMA public TO ovc_host_owner;
SELECT 1/(NOT has_schema_privilege('ovc_host_owner','public','CREATE')
 AND NOT rolcanlogin AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member=r.oid))::int
FROM pg_roles r WHERE rolname='ovc_host_owner';
SET LOCAL search_path=pg_catalog,public;
SET LOCAL ROLE lesson_writer;
INSERT INTO public.lessons VALUES('scheduled',now(),60);
RESET ROLE;
UPDATE public.video_host SET phase='stopping',changed_at=clock_timestamp();
SET LOCAL ROLE lesson_writer;
DO $$
BEGIN
 INSERT INTO public.lessons VALUES('scheduled',now(),60);
 RAISE EXCEPTION 'missing stop fence';
EXCEPTION WHEN serialization_failure THEN
 IF SQLERRM <> 'retry schedule update' THEN RAISE; END IF;
 RAISE NOTICE 'stop protected';
END $$;
RESET ROLE;
SELECT 1/(count(*)=1)::int FROM public.lessons;
REVOKE USAGE ON SCHEMA public FROM ovc_host_owner;
SELECT 1/(NOT has_schema_privilege('ovc_host_owner','public','USAGE'))::int;
ROLLBACK;
SQL
