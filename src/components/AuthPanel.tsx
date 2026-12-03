import { useState } from "react";
import { supabase } from "../lib/supabase";
export default function AuthPanel({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<"login"|"signup">("login");
  const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [name, setName] = useState(""); const [busy, setBusy] = useState(false); const [message, setMessage] = useState("");
  const submit = async () => {
    if (!supabase) return setMessage("ابتدا اطلاعات اتصال Supabase را در فایل .env وارد کنید.");
    setBusy(true); setMessage("");
    try {
      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email, password }); if (error) throw error;
      } else {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { display_name: name } } });
        if (error) throw error;
        // The database trigger creates the customer profile safely.
      }
      onDone();
    } catch (e) { setMessage(e instanceof Error ? e.message : "خطا در احراز هویت"); }
    finally { setBusy(false); }
  };
  return <div className="auth-card"><span className="eyebrow">MISU ACCOUNT</span><h2>{mode === "login" ? "ورود به حساب" : "ساخت حساب مشتری"}</h2>
    {mode === "signup" && <label>نام نمایشی<input value={name} onChange={e=>setName(e.target.value)} placeholder="نام شما"/></label>}
    <label>ایمیل<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@example.com"/></label>
    <label>رمز عبور<input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="حداقل ۶ کاراکتر"/></label>
    {message && <p className="error-text">{message}</p>}
    <button className="primary-button" disabled={busy || !email || password.length < 6 || (mode === "signup" && !name.trim())} onClick={submit}>{busy ? "لطفاً صبر کنید…" : mode === "login" ? "ورود" : "ثبت‌نام"}</button>
    <button className="text-button" onClick={()=>setMode(mode === "login" ? "signup" : "login")}>{mode === "login" ? "حساب ندارید؟ ثبت‌نام" : "قبلاً حساب ساخته‌اید؟ ورود"}</button>
  </div>;
}
