CREATE OR REPLACE FUNCTION public.reserve_video_automation_run(p_workspace uuid, p_format text, p_date date, p_publish timestamp with time zone, p_video text, p_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE a public.video_automation; rid uuid; gj jsonb; inp jsonb;
BEGIN
 SELECT * INTO a FROM public.video_automation WHERE workspace_id=p_workspace FOR UPDATE;
 IF NOT FOUND OR NOT a.enabled OR a.paused_reason IS NOT NULL OR NOT(p_format=ANY(a.formats)) OR p_publish<=now() OR p_publish>now()+interval '1 hour' OR p_hash !~ '^[a-f0-9]{64}$' THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM public.video_automation_runs WHERE workspace_id=p_workspace AND format=p_format AND local_date=p_date AND NOT private_test) THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.youtube_connections WHERE workspace_id=p_workspace AND user_id=a.user_id) THEN RETURN NULL; END IF;
 -- Short video model is the owner's choice (settings.shortEngine); only known engines are accepted.
 inp=jsonb_build_object('topic','Daily history video','format',p_format,'durationSec',CASE WHEN p_format='short' THEN a.short_seconds ELSE a.long_seconds END,'archetype','auto','style',coalesce(a.settings->>'defaultStyle','3D animated cartoon'),'voice','onyx','engine',CASE WHEN p_format='short' THEN CASE WHEN a.settings->>'shortEngine'='ai-image' THEN 'ai-image' ELSE 'advanced' END ELSE 'own' END);
 INSERT INTO public.videos(id,user_id,data) VALUES(p_video,a.user_id,jsonb_build_object('id',p_video,'workspaceId',p_workspace,'title','Daily history video','description','','input',inp,'status','running','stage','script','progress',0,'detail','Daily automation queued','createdAt',floor(extract(epoch FROM now())*1000)));
 INSERT INTO public.video_automation_runs(workspace_id,user_id,format,local_date,publish_at,generate_at,video_id,status) VALUES(p_workspace,a.user_id,p_format,p_date,p_publish,p_publish-interval '1 hour',p_video,'generating') RETURNING id INTO rid;
 gj=public.start_generation_job(p_video,a.user_id,a.settings,p_hash);
 UPDATE public.generation_jobs SET request=request||jsonb_build_object('automation',jsonb_build_object('id',rid,'focus',a.focus)) WHERE id=(gj->>'id')::uuid;
 UPDATE public.video_automation_runs SET generation_job_id=(gj->>'id')::uuid WHERE id=rid;
 RETURN jsonb_build_object('id',rid,'generationJobId',gj->>'id');
END $function$;