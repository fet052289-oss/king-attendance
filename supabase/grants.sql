-- 建專案時沒勾「Grant API access to new tables automatically」時，請補跑這份（可重複執行）。
-- 未登入（anon）不需要讀寫任何資料表；登入後（authenticated）能做什麼，由 schema.sql 的 RLS 權限決定。
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table people, sites, punches, leaves, admin_kv, settings_private to authenticated;
grant select, update on table settings to authenticated;
grant execute on function my_pid(), is_admin(), give_consent() to authenticated;
revoke all on table people, sites, punches, leaves, settings, settings_private, admin_kv from anon;
revoke execute on function give_consent() from anon;
