import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { supabase } from "../lib/supabase";
import type { CafeOrder, Category, Extra, Product } from "../lib/types";
import { money, dateTimeFa, jalaliDate } from "../lib/format";
import { Download, RefreshCw, Plus, Check, Printer, LogOut, Package, ClipboardList, TicketPercent, CalendarDays, Music2 } from "lucide-react";
import Receipt from "./Receipt";

type Props = { onClose: () => void; adminName: string };
export default function AdminPanel({ onClose, adminName }: Props) {
  const [tab, setTab] = useState("orders");
  const [orders, setOrders] = useState<CafeOrder[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [extras, setExtras] = useState<Extra[]>([]);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [showReceipt, setShowReceipt] = useState<CafeOrder | null>(null);

  const load = async () => {
    if (!supabase) return;
    setBusy(true);
    const [o,p,c,x] = await Promise.all([
      supabase.from("orders").select("*,order_items(*,order_item_extras(*))").order("created_at",{ascending:false}).limit(1000),
      supabase.from("menu_items").select("*,menu_item_extras(extra_id,extras(*))").order("sort_order"),
      supabase.from("menu_categories").select("*").order("sort_order"),
      supabase.from("extras").select("*").order("name")
    ]);
    if (o.error) setNotice(o.error.message); else setOrders((o.data || []) as CafeOrder[]);
    if (!p.error) setProducts((p.data || []) as Product[]);
    if (!c.error) setCategories((c.data || []) as Category[]);
    if (!x.error) setExtras((x.data || []) as Extra[]);
    setBusy(false);
  };
  useEffect(() => { void load(); const t = window.setInterval(()=>void load(), 60000); return ()=>window.clearInterval(t); }, []);

  const updateOrder = async (order: CafeOrder, action: "approve"|"settle"|"cancel") => {
    if (!supabase) return;
    setNotice("");
    let args: Record<string, unknown> = { p_order_id: order.id };
    const rpc = action === "approve" ? "approve_cafe_order" : action === "settle" ? "settle_cafe_order" : "cancel_cafe_order";
    if (action === "settle") {
      const cashText = prompt(`مبلغ نقدی از ${money(order.total)} تومان`, "0");
      if (cashText === null) return;
      const cash = Number(cashText);
      if (!Number.isFinite(cash) || cash < 0 || cash > Number(order.total)) { setNotice("مبلغ نقدی معتبر نیست."); return; }
      const cardText = prompt(`مبلغ کارت (مانده تا ${money(order.total)} تومان)`, String(Math.max(0, Number(order.total) - cash)));
      if (cardText === null) return;
      const card = Number(cardText);
      if (!Number.isFinite(card) || card < 0 || Math.round((cash + card) * 100) !== Math.round(Number(order.total) * 100)) { setNotice("جمع مبلغ نقدی و کارت باید برابر مبلغ سفارش باشد."); return; }
      args = { p_order_id: order.id, p_cash_amount: cash, p_card_amount: card };
    }
    const { error } = await supabase.rpc(rpc, args);
    if (error) setNotice(error.message); else { setNotice("وضعیت سفارش به‌روزرسانی شد."); await load(); }
  };
  const saveProduct = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); if (!supabase) return;
    const fd = new FormData(e.currentTarget);
    const row = { name: String(fd.get("name")), description: String(fd.get("description") || ""), price: Number(fd.get("price")), image_url: String(fd.get("image_url") || "") || null, category_id: String(fd.get("category_id") || "") || null, is_available: fd.get("is_available") === "on", is_published: true };
    const result = editing ? await supabase.from("menu_items").update(row).eq("id",editing.id) : await supabase.from("menu_items").insert(row);
    if (result.error) setNotice(result.error.message); else { setNotice("محصول ذخیره شد."); setEditing(null); await load(); }
  };
  const saveCategory = async () => {
    const name = prompt("نام دسته‌بندی جدید:"); if (!name?.trim() || !supabase) return;
    const { error } = await supabase.from("menu_categories").insert({name:name.trim()});
    setNotice(error?.message || "دسته‌بندی اضافه شد."); await load();
  };
  const editCategory = async (category:Category) => {
    const name=prompt("نام جدید دسته‌بندی:",category.name);if(!name?.trim()||!supabase)return;
    const {error}=await supabase.from("menu_categories").update({name:name.trim()}).eq("id",category.id);
    setNotice(error?.message||"دسته‌بندی ویرایش شد.");await load();
  };
  const deleteCategory = async (category:Category) => {
    if(!confirm(`دسته‌بندی «${category.name}» حذف شود؟ محصولات آن بدون دسته باقی می‌مانند.`)||!supabase)return;
    const {error}=await supabase.from("menu_categories").delete().eq("id",category.id);
    setNotice(error?.message||"دسته‌بندی حذف شد.");await load();
  };
  const saveExtra = async () => {
    const name = prompt("نام افزودنی:"); if (!name?.trim() || !supabase) return;
    const price = Number(prompt("قیمت افزودنی به تومان:", "0") || 0);
    const { error } = await supabase.from("extras").insert({name:name.trim(),price});
    setNotice(error?.message || "افزودنی اضافه شد."); await load();
  };
  const report = () => {
    const today = new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Tehran"});
    const todays = orders.filter(o => o.status === "paid" && new Date(o.paid_at || o.created_at).toLocaleDateString("en-CA",{timeZone:"Asia/Tehran"}) === today);
    const total = todays.reduce((s,o)=>s+Number(o.total),0);
    const cash = todays.reduce((s,o)=>s+Number(o.cash_amount||0),0);
    const card = todays.reduce((s,o)=>s+Number(o.card_amount||0),0);
    const items = new Map<string,{quantity:number;revenue:number}>();
    // Allocate order-level coupon discounts proportionally so item revenue reconciles to collected sales.
    todays.forEach(o=>{
      const lines=o.order_items||[];
      const subtotal=lines.reduce((sum,line)=>sum+Number(line.line_total||0),0);
      let allocated=0;
      lines.forEach((line,index)=>{
        const lineTotal=Number(line.line_total||0);
        const share=index===lines.length-1
          ? Math.max(0,Number(o.discount_total||0)-allocated)
          : subtotal>0 ? Math.round(Number(o.discount_total||0)*lineTotal/subtotal*100)/100 : 0;
        allocated+=share;
        const old=items.get(line.item_name)||{quantity:0,revenue:0};
        items.set(line.item_name,{quantity:old.quantity+Number(line.quantity),revenue:old.revenue+Math.max(0,lineTotal-share)});
      });
    });
    const body = ["گزارش فروش روزانه Misu",`تاریخ: ${jalaliDate()}`,`تعداد سفارش تسویه‌شده: ${todays.length}`,`مجموع فروش: ${money(total)} تومان`,`نقدی: ${money(cash)} تومان`,`کارت: ${money(card)} تومان`,"","فروش محصولات:",...Array.from(items.entries()).sort((a,b)=>b[1].quantity-a[1].quantity).map(([name,v])=>`${name} | تعداد: ${v.quantity} | فروش: ${money(v.revenue)} تومان`),"","جزئیات سفارش‌ها:",...todays.map(o=>`${o.order_number || o.id} | ${o.customer_name} | ${money(o.total)} تومان | نقدی ${money(o.cash_amount)} | کارت ${money(o.card_amount)}`)].join("\n");
    const a=document.createElement("a"); a.href=URL.createObjectURL(new Blob(["\ufeff"+body],{type:"text/plain;charset=utf-8"})); a.download=`misu-sales-${jalaliDate()}.txt`; a.click(); URL.revokeObjectURL(a.href);
  };
  const nav = [
    ["orders","سفارش‌ها",ClipboardList],["products","محصولات",Package],["extras","افزودنی‌ها",Plus],
    ["coupons","کدهای تخفیف",TicketPercent],["discounts","تخفیف زمان‌دار",TicketPercent],["events","رویدادها",CalendarDays],["music","پیشنهاد موسیقی",Music2]
  ] as const;
  return <div className="admin-wrap">
    <aside className="admin-sidebar"><div className="admin-brand"><img src={`${import.meta.env.BASE_URL}images/misu-logo.png`}/><b>مدیریت Misu</b></div>
      {nav.map(([id,label,Icon])=><button key={id} className={tab===id?"selected":""} onClick={()=>setTab(id)}><Icon size={17}/>{label}</button>)}
      <button className="logout-button" onClick={async()=>{await supabase?.auth.signOut();onClose();}}><LogOut size={17}/> خروج از حساب</button>
    </aside>
    <section className="admin-content"><header className="admin-header"><div><span className="eyebrow">MISU CONTROL CENTER</span><h1>{nav.find(n=>n[0]===tab)?.[1]}</h1><small>خوش آمدید، {adminName}</small></div><div className="admin-tools"><button onClick={()=>void load()}><RefreshCw size={16}/> بروزرسانی</button><button onClick={report}><Download size={16}/> گزارش امروز</button></div></header>
      {notice && <p className="notice">{notice}</p>}
      {tab==="orders" && <div className="admin-list">{orders.map(o=><article className="order-card" key={o.id}><div className="order-top"><b>{o.order_number ? `سفارش #${o.order_number} · ${dateTimeFa(o.approved_at || o.created_at)}` : "در انتظار تأیید"}</b><span className={`status status-${o.status}`}>{({pending:"جدید",approved:"تأیید شده",paid:"تسویه شده",cancelled:"لغو شده"} as Record<string,string>)[o.status]}</span></div><div className="order-meta">{o.customer_name} · {dateTimeFa(o.created_at)}</div>{o.order_items?.map(i=><div className="order-item" key={i.id}><span>{i.item_name} × {money(i.quantity)}{i.order_item_extras?.length ? <small className="order-extra-note"> · افزودنی: {i.order_item_extras.map(x=>x.extra_name).join("، ")}</small> : null}</span><span>{money(i.line_total)} تومان</span></div>)}<div className="order-total">مبلغ: {money(o.total)} تومان</div><div className="order-actions"><button onClick={()=>setShowReceipt(o)}><Printer size={15}/> رسید</button>{o.status==="pending" && <button className="positive" onClick={()=>void updateOrder(o,"approve")}><Check size={15}/> تأیید</button>}{o.status==="approved" && <button className="positive" onClick={()=>void updateOrder(o,"settle")}><Check size={15}/> ثبت تسویه</button>}{(o.status==="pending"||o.status==="approved") && <button onClick={()=>{if(confirm("این سفارش لغو شود؟"))void updateOrder(o,"cancel");}}>لغو سفارش</button>}</div></article>)}</div>}
      {tab==="products" && <><button className="primary-button compact" onClick={()=>setEditing({id:"",name:"",description:"",price:0,category_id:null,image_url:null,is_available:true,is_published:true,sort_order:0})}><Plus size={16}/> محصول جدید</button><button className="secondary-button compact" onClick={saveCategory}>افزودن دسته‌بندی</button>{editing && <form className="editor-form" onSubmit={saveProduct}><h3>{editing.id?"ویرایش محصول":"محصول جدید"}</h3><label>نام<input name="name" defaultValue={editing.name} required/></label><label>توضیحات<textarea name="description" defaultValue={editing.description||""}/></label><label>قیمت (تومان)<input name="price" type="number" min="0" defaultValue={editing.price} required/></label><label>آدرس تصویر محصول<input name="image_url" type="url" defaultValue={editing.image_url||""} placeholder="https://..."/></label><label>دسته‌بندی<select name="category_id" defaultValue={editing.category_id||""}><option value="">بدون دسته</option>{categories.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label><label className="check-label"><input type="checkbox" name="is_available" defaultChecked={editing.is_available}/> موجود است</label><button className="primary-button compact">ذخیره</button><button type="button" className="secondary-button compact" onClick={()=>setEditing(null)}>انصراف</button></form>}<div className="table-wrap"><table><thead><tr><th>محصول</th><th>قیمت</th><th>وضعیت</th><th>عملیات</th></tr></thead><tbody>{products.map(p=><tr key={p.id}><td>{p.name}</td><td>{money(p.price)}</td><td>{p.is_available?"موجود":"ناموجود"}</td><td><button onClick={()=>setEditing(p)}>ویرایش</button><button onClick={async()=>{if(confirm("محصول حذف شود؟")&&supabase){const {error}=await supabase.from("menu_items").delete().eq("id",p.id);setNotice(error?.message||"حذف شد");await load();}}}>حذف</button></td></tr>)}</tbody></table></div><h3>مدیریت دسته‌بندی‌ها</h3><div className="table-wrap"><table><thead><tr><th>دسته‌بندی</th><th>عملیات</th></tr></thead><tbody>{categories.map(c=><tr key={c.id}><td>{c.name}</td><td><button onClick={()=>void editCategory(c)}>ویرایش</button><button onClick={()=>void deleteCategory(c)}>حذف</button></td></tr>)}</tbody></table></div></>}
      {tab==="extras" && <ExtrasManager products={products} extras={extras} reload={load} setNotice={setNotice} />}
      {tab==="coupons" && <CouponManager/>}
      {tab==="discounts" && <ProductDiscountManager products={products} reload={load} setNotice={setNotice}/>}
      {tab==="events" && <EventManager/>}
      {tab==="music" && <MusicManager/>}
      {busy && <p className="muted">در حال دریافت اطلاعات…</p>}
    </section>
    {showReceipt && <div className="receipt-modal"><div className="receipt-actions"><b>رسید سفارش</b><button onClick={()=>window.print()}><Printer size={16}/> چاپ</button><button onClick={()=>setShowReceipt(null)}>بستن</button></div><Receipt customerName={showReceipt.customer_name} orderCode={showReceipt.order_number ? `#${showReceipt.order_number} · ${new Intl.DateTimeFormat("fa-IR",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Tehran"}).format(new Date(showReceipt.approved_at || showReceipt.created_at))}` : "در انتظار تأیید"} createdAt={showReceipt.created_at} lines={(showReceipt.order_items||[]).map(i=>({product:{id:i.id,name:i.item_name,price:i.unit_price} as any,quantity:i.quantity,extras:(i.order_item_extras||[]).map(x=>({id:x.extra_name,name:x.extra_name,price:x.extra_price,is_active:true}))}))} total={showReceipt.total} discount={showReceipt.discount_total}/></div>}
  </div>;
}
function ExtrasManager({products,extras,reload,setNotice}:{products:Product[];extras:Extra[];reload:()=>Promise<void>;setNotice:(s:string)=>void}){
 const [selectedProduct,setSelectedProduct]=useState(products[0]?.id||"");
 const [linked,setLinked]=useState<string[]>([]);
 useEffect(()=>{if(!selectedProduct||!supabase)return;void supabase.from("menu_item_extras").select("extra_id").eq("menu_item_id",selectedProduct).then(({data})=>setLinked((data||[]).map(x=>x.extra_id)));},[selectedProduct,extras]);
 const toggle=async(id:string,checked:boolean)=>{if(!supabase)return;const result=checked?await supabase.from("menu_item_extras").insert({menu_item_id:selectedProduct,extra_id:id}):await supabase.from("menu_item_extras").delete().eq("menu_item_id",selectedProduct).eq("extra_id",id);if(result.error)setNotice(result.error.message);else setLinked(old=>checked?[...old,id]:old.filter(x=>x!==id));};
 return <div><button className="primary-button compact" onClick={async()=>{const name=prompt("نام افزودنی");if(!name||!supabase)return;const price=Number(prompt("قیمت افزودنی به تومان","0")||0);const {error}=await supabase.from("extras").insert({name,price});setNotice(error?.message||"افزودنی ساخته شد");await reload();}}>افزودن افزودنی</button><div className="editor-form"><h3>اتصال افزودنی به محصول</h3><label>محصول<select value={selectedProduct} onChange={e=>setSelectedProduct(e.target.value)}>{products.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>{extras.map(x=><label className="check-label" key={x.id}><input type="checkbox" checked={linked.includes(x.id)} onChange={e=>void toggle(x.id,e.target.checked)}/>{x.name} — {money(x.price)} تومان</label>)}</div><div className="table-wrap"><table><thead><tr><th>نام</th><th>قیمت</th><th>وضعیت</th></tr></thead><tbody>{extras.map(x=><tr key={x.id}><td>{x.name}</td><td>{money(x.price)}</td><td>{x.is_active?"فعال":"غیرفعال"}</td></tr>)}</tbody></table></div></div>;
}
function tehranInputToIso(value: string) {
  // datetime-local has no timezone; interpret the entered wall time as Tehran time.
  return new Date(`${value}:00+03:30`).toISOString();
}
function ProductDiscountManager({products,reload,setNotice}:{products:Product[];reload:()=>Promise<void>;setNotice:(s:string)=>void}) {
  const [rows,setRows] = useState<any[]>([]);
  const [showForm,setShowForm] = useState(false);
  const [busy,setBusy] = useState(false);
  const [form,setForm] = useState({menu_item_id:"",discount_type:"percent" as "percent"|"fixed",discount_value:"10",starts_at:"",ends_at:""});
  const load = async () => {
    if (!supabase) return;
    const {data,error} = await supabase.from("product_discounts").select("*,menu_items(name)").order("created_at",{ascending:false});
    if(error) setNotice(error.message); else setRows(data||[]);
  };
  useEffect(()=>{void load();},[]);
  const save = async (e:FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if(!supabase) return;
    const value=Number(form.discount_value);
    const start=new Date(tehranInputToIso(form.starts_at)), end=new Date(tehranInputToIso(form.ends_at));
    if(!form.menu_item_id || !Number.isFinite(value) || value<=0 || (form.discount_type==="percent"&&value>100) || !form.starts_at || !form.ends_at || end<=start) {
      setNotice("محصول، مقدار تخفیف و بازه زمانی را درست وارد کنید."); return;
    }
    setBusy(true);
    const {error}=await supabase.from("product_discounts").insert({menu_item_id:form.menu_item_id,discount_type:form.discount_type,discount_value:value,starts_at:start.toISOString(),ends_at:end.toISOString(),is_active:true});
    setBusy(false);
    if(error) setNotice(error.message); else {setNotice("تخفیف زمان‌دار ثبت شد.");setShowForm(false);await load();await reload();}
  };
  return <div>
    <button className="primary-button compact" onClick={()=>{setForm({menu_item_id:products[0]?.id||"",discount_type:"percent",discount_value:"10",starts_at:"",ends_at:""});setShowForm(v=>!v);}}>تعریف تخفیف زمان‌دار</button>
    <p className="muted">تخفیف فقط در بازه شروع و پایان اعمال می‌شود و مبلغ نهایی در دیتابیس دوباره محاسبه خواهد شد.</p>
    {showForm&&<form className="editor-form" onSubmit={save}>
      <h3>تخفیف جدید</h3>
      <label>محصول<select required value={form.menu_item_id} onChange={e=>setForm({...form,menu_item_id:e.target.value})}><option value="">انتخاب محصول</option>{products.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>نوع تخفیف<select value={form.discount_type} onChange={e=>setForm({...form,discount_type:e.target.value as "percent"|"fixed"})}><option value="percent">درصدی</option><option value="fixed">مبلغ ثابت (تومان)</option></select></label>
      <label>{form.discount_type==="percent"?"درصد تخفیف":"مبلغ تخفیف (تومان)"}<input type="number" min="0.01" max={form.discount_type==="percent"?100:undefined} step="0.01" required value={form.discount_value} onChange={e=>setForm({...form,discount_value:e.target.value})}/></label>
      <label>شروع تخفیف<input type="datetime-local" required value={form.starts_at} onChange={e=>setForm({...form,starts_at:e.target.value})}/></label>
      <label>پایان تخفیف<input type="datetime-local" required value={form.ends_at} onChange={e=>setForm({...form,ends_at:e.target.value})}/></label>
      <div><button className="primary-button compact" disabled={busy}>{busy?"در حال ذخیره…":"ذخیره تخفیف"}</button><button type="button" className="secondary-button compact" onClick={()=>setShowForm(false)}>انصراف</button></div>
    </form>}
    <div className="table-wrap"><table><thead><tr><th>محصول</th><th>نوع</th><th>مقدار</th><th>شروع</th><th>پایان</th><th>وضعیت</th><th>عملیات</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td>{r.menu_items?.name||"محصول حذف‌شده"}</td><td>{r.discount_type==="percent"?"درصدی":"مبلغ ثابت"}</td><td>{money(r.discount_value)}{r.discount_type==="percent"?"٪":" تومان"}</td><td>{dateTimeFa(r.starts_at)}</td><td>{dateTimeFa(r.ends_at)}</td><td>{r.is_active?"فعال":"غیرفعال"}</td><td><button onClick={async()=>{const {error}=await supabase!.from("product_discounts").update({is_active:!r.is_active}).eq("id",r.id);setNotice(error?.message||"وضعیت تغییر کرد.");await load();await reload();}}> {r.is_active?"غیرفعال‌کردن":"فعال‌کردن"}</button><button onClick={async()=>{if(!confirm("این تخفیف حذف شود؟"))return;const {error}=await supabase!.from("product_discounts").delete().eq("id",r.id);setNotice(error?.message||"تخفیف حذف شد.");await load();await reload();}}>حذف</button></td></tr>)}</tbody></table></div>
  </div>;
}
function CouponManager(){
  const [rows,setRows]=useState<any[]>([]); const [msg,setMsg]=useState(""); const [show,setShow]=useState(false); const [busy,setBusy]=useState(false);
  const [form,setForm]=useState({code:"",discount_type:"percent" as "percent"|"fixed",discount_value:"10",usage_limit:"",starts_at:"",ends_at:""});
  const load=async()=>{if(!supabase)return;const {data,error}=await supabase.from("coupons").select("*").order("created_at",{ascending:false});if(error)setMsg(error.message);else setRows(data||[]);};
  useEffect(()=>{void load();},[]);
  const save=async(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();if(!supabase)return;const value=Number(form.discount_value);const limit=form.usage_limit.trim()?Number(form.usage_limit):null;const start=form.starts_at?new Date(tehranInputToIso(form.starts_at)):null;const end=form.ends_at?new Date(tehranInputToIso(form.ends_at)):null;
    if(!form.code.trim()||!Number.isFinite(value)||value<=0||(form.discount_type==="percent"&&value>100)||(limit!==null&&(!Number.isInteger(limit)||limit<1))||(start&&end&&end<=start)){setMsg("اطلاعات کد تخفیف معتبر نیست.");return;}
    setBusy(true);const {error}=await supabase.from("coupons").insert({code:form.code.trim().toUpperCase().replace(/\s+/g,""),discount_type:form.discount_type,discount_value:value,usage_limit:limit,starts_at:start?.toISOString()||null,ends_at:end?.toISOString()||null,is_active:true});setBusy(false);if(error)setMsg(error.message);else{setMsg("کد تخفیف ساخته شد.");setShow(false);setForm({code:"",discount_type:"percent",discount_value:"10",usage_limit:"",starts_at:"",ends_at:""});await load();}
  };
  return <div><button className="primary-button compact" onClick={()=>setShow(v=>!v)}>ساخت کد تخفیف</button>{msg&&<p className="notice">{msg}</p>}
    {show&&<form className="editor-form" onSubmit={save}><h3>کد تخفیف جدید</h3>
      <label>کد تخفیف<input required value={form.code} onChange={e=>setForm({...form,code:e.target.value.toUpperCase()})} placeholder="مثلاً MISU20"/></label>
      <label>نوع تخفیف<select value={form.discount_type} onChange={e=>setForm({...form,discount_type:e.target.value as "percent"|"fixed"})}><option value="percent">درصدی</option><option value="fixed">مبلغ ثابت</option></select></label>
      <label>{form.discount_type==="percent"?"درصد تخفیف":"مبلغ تخفیف (تومان)"}<input type="number" min="0.01" max={form.discount_type==="percent"?100:undefined} step="0.01" required value={form.discount_value} onChange={e=>setForm({...form,discount_value:e.target.value})}/></label>
      <label>محدودیت تعداد استفاده (اختیاری)<input type="number" min="1" step="1" value={form.usage_limit} onChange={e=>setForm({...form,usage_limit:e.target.value})} placeholder="بدون محدودیت"/></label>
      <label>شروع اعتبار (اختیاری)<input type="datetime-local" value={form.starts_at} onChange={e=>setForm({...form,starts_at:e.target.value})}/></label>
      <label>پایان اعتبار (اختیاری)<input type="datetime-local" value={form.ends_at} onChange={e=>setForm({...form,ends_at:e.target.value})}/></label>
      <div><button className="primary-button compact" disabled={busy}>{busy?"در حال ذخیره…":"ذخیره کد"}</button><button type="button" className="secondary-button compact" onClick={()=>setShow(false)}>انصراف</button></div>
    </form>}
    <div className="table-wrap"><table><thead><tr><th>کد</th><th>نوع</th><th>مقدار</th><th>استفاده</th><th>اعتبار</th><th>وضعیت</th><th>عملیات</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td>{r.code}</td><td>{r.discount_type==="percent"?"درصدی":"ثابت"}</td><td>{money(r.discount_value)}{r.discount_type==="percent"?"٪":" تومان"}</td><td>{r.usage_count}/{r.usage_limit||"∞"}</td><td>{r.starts_at?dateTimeFa(r.starts_at):"بدون شروع"} تا {r.ends_at?dateTimeFa(r.ends_at):"بدون پایان"}</td><td>{r.is_active?"فعال":"غیرفعال"}</td><td><button onClick={async()=>{const {error}=await supabase!.from("coupons").update({is_active:!r.is_active}).eq("id",r.id);setMsg(error?.message||"وضعیت تغییر کرد.");await load();}}>{r.is_active?"غیرفعال‌کردن":"فعال‌کردن"}</button><button onClick={async()=>{if(!confirm("کد تخفیف حذف شود؟"))return;const {error}=await supabase!.from("coupons").delete().eq("id",r.id);setMsg(error?.message||"کد حذف شد.");await load();}}>حذف</button></td></tr>)}</tbody></table></div>
  </div>;
}
function EventManager(){const [rows,setRows]=useState<any[]>([]);const [msg,setMsg]=useState("");const load=()=>{if(supabase)void supabase.from("cafe_events").select("*").order("starts_at",{ascending:false}).then(({data,error})=>{if(error)setMsg(error.message);else setRows(data||[])});};useEffect(load,[]);return <div><button className="primary-button compact" onClick={async()=>{const title=prompt("عنوان رویداد");if(!title||!supabase)return;const starts=prompt("زمان شروع (ISO)، مثال 2026-12-01T18:00:00+03:30");if(!starts)return;const {error}=await supabase.from("cafe_events").insert({title,starts_at:starts,is_published:false});setMsg(error?.message||"رویداد ساخته شد");load();}}>ایجاد رویداد</button>{msg&&<p>{msg}</p>}<div className="table-wrap"><table><thead><tr><th>عنوان</th><th>زمان</th><th>انتشار</th><th>عملیات</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td>{r.title}</td><td>{dateTimeFa(r.starts_at)}</td><td>{r.is_published?"منتشر":"پیش‌نویس"}</td><td><button onClick={async()=>{const {error}=await supabase!.from("cafe_events").update({is_published:!r.is_published}).eq("id",r.id);setMsg(error?.message||"وضعیت انتشار تغییر کرد");load();}}>تغییر انتشار</button></td></tr>)}</tbody></table></div></div>}
function MusicManager(){const [rows,setRows]=useState<any[]>([]);useEffect(()=>{if(supabase)void supabase.from("music_suggestions").select("*").order("created_at",{ascending:false}).then(({data})=>setRows(data||[]));},[]);return <div className="table-wrap"><table><thead><tr><th>مشتری</th><th>آهنگ</th><th>خواننده</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td>{r.customer_name}</td><td>{r.song_title}</td><td>{r.artist}</td></tr>)}</tbody></table></div>}
