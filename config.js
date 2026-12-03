// Supabase 連線設定（anon key 本來就是公開用的，資料安全靠資料庫權限 RLS 保護）
window.APP_CONFIG = {
  SUPABASE_URL: '',       // 例如 https://abcdefgh.supabase.co
  SUPABASE_ANON_KEY: ''   // Project Settings → API → anon public
};
