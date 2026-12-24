-- 민간 서버 지원 1단계 (추가 전용). 새 코드를 배포하기 "전에" 실행한다.
-- 기존 키·제약은 하나도 건드리지 않으므로, 배포돼 있는 옛 사이트와 옛 수집기가 그대로 동작한다.
-- 여러 번 실행해도 안전. 새 코드 배포 후에는 supabase/schema.sql 전체를 실행해 2단계(키 교체)를 마친다.

alter table public.usage_weekly          add column if not exists environment text not null default 'gov';
alter table public.usage_collection_runs add column if not exists environment text not null default 'gov';

do $$
begin
  -- 새 코드가 쓰는 upsert 키. 옛 키 (company_id, week_start) 는 그대로 둔다.
  if not exists (select 1 from pg_constraint where conname = 'usage_weekly_env_company_week_key' and conrelid = 'public.usage_weekly'::regclass) then
    alter table public.usage_weekly add constraint usage_weekly_env_company_week_key unique (environment, company_id, week_start);
  end if;
end $$;
