CREATE OR REPLACE FUNCTION public.complete_video_automation_upload(p_run uuid, p_owner uuid, p_fence bigint, p_youtube text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.video_automation_runs; late boolean;
BEGIN
 SELECT * INTO r FROM public.video_automation_runs WHERE id=p_run FOR UPDATE;
 IF NOT FOUND OR r.status<>'uploading' OR r.lease_owner IS DISTINCT FROM p_owner OR r.fence<>p_fence OR r.lease_until<=now() OR p_youtube !~ '^[A-Za-z0-9_-]{1,64}$' THEN RETURN false; END IF;
 -- A video that finished after its posting time is posted as soon as it is ready (late-post window is enforced by the app).
 late := NOT r.private_test AND r.publish_at<=now();
 IF NOT EXISTS(SELECT 1 FROM public.video_automation WHERE workspace_id=r.workspace_id AND (enabled OR r.private_test) AND paused_reason IS NULL) THEN RETURN false; END IF;
 UPDATE public.video_automation_runs SET status=CASE WHEN late THEN 'published' ELSE 'scheduled' END,youtube_id=p_youtube,upload_offset=upload_size,lease_until=NULL,updated_at=now() WHERE id=p_run;
 UPDATE public.videos SET data=data||jsonb_build_object('youtubeId',p_youtube)||CASE WHEN r.private_test THEN jsonb_build_object('youtubePrivacy','private') WHEN late THEN jsonb_build_object('youtubePrivacy','public','publishedAt',now()) ELSE jsonb_build_object('scheduledPublishAt',r.publish_at) END,updated_at=now() WHERE id=r.video_id AND user_id=r.user_id;
 UPDATE public.generation_jobs SET status='done',updated_at=now() WHERE id=r.generation_job_id AND status='handoff';
 RETURN true;
END $function$;

-- Owner-requested resume of a paused background video (not daily-automation runs): new capability, interrupted steps may run once more.
CREATE OR REPLACE FUNCTION public.resume_generation_job(p_job uuid, p_user uuid, p_new_hash text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE j public.generation_jobs;
BEGIN
 IF p_new_hash !~ '^[a-f0-9]{64}$' THEN RETURN false; END IF;
 SELECT * INTO j FROM public.generation_jobs WHERE id=p_job AND user_id=p_user FOR UPDATE;
 IF NOT FOUND OR j.status<>'paused' OR (j.request ? 'automation') THEN RETURN false; END IF;
 UPDATE public.generation_steps SET status='uncertain',retries=0,updated_at=clock_timestamp()-interval '5 minutes' WHERE job_id=p_job AND status IN ('intent','uncertain');
 UPDATE public.generation_jobs SET status='queued',token_hash=p_new_hash,error=NULL,fence=fence+1,lease_owner=NULL,lease_until=NULL,recovery_count=0,expires_at=clock_timestamp()+interval '24 hours',updated_at=clock_timestamp() WHERE id=p_job;
 UPDATE public.videos SET data=(data-'error')||jsonb_build_object('status','running','detail','Resuming in the background · safe to close your browser','generationJob',jsonb_build_object('id',p_job,'status','queued')),updated_at=clock_timestamp() WHERE id=j.video_id AND user_id=p_user;
 RETURN true;
END $function$;

REVOKE ALL ON FUNCTION public.resume_generation_job(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resume_generation_job(uuid, uuid, text) TO service_role;