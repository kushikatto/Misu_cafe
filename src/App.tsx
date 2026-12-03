import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { ShoppingBag, Search, Coffee, Plus, Minus, ShieldCheck, X, Music2, CalendarDays, UserRound } from "lucide-react";
import { supabase, isSupabaseConfigured } from "./lib/supabase";
import type { CartLine, Category, Extra, Product } from "./lib/types";
import { money } from "./lib/format";
import Receipt from "./components/Receipt";
import AuthPanel from "./components/AuthPanel";
import AdminPanel from "./components/AdminPanel";

const demoCategories: Category[] = [
  {id:"hot",name:"نوشیدنی گرم",description:null,sort_order:1,is_published:true},
  {id:"cold",name:"نوشیدنی سرد",description:null,sort_order:2,is_published:true},
  {id:"dessert",name:"دسر",description:null,sort_order:3,is_published:true}
];
const demoProducts: Product[] = [
  {id:"1",category_id:"hot",name:"لاته",description:"اسپرسو و شیر با بافت لطیف",price:125000,image_url:null,is_available:true,is_published:true,sort_order:1},
  {id:"2",category_id:"hot",name:"کاپوچینو",description:"اسپرسو، شیر و فوم مخملی",price:115000,image_url:null,is_available:true,is_published:true,sort_order:2},
  {id:"3",category_id:"hot",name:"آمریکانو",description:"اسپرسو با آب داغ",price:95000,image_url:null,is_available:true,is_published:true,sort_order:3},
  {id:"4",category_id:"cold",name:"آیس لاته",description:"لاته خنک با یخ",price:135000,image_url:null,is_available:true,is_published:true,sort_order:4},
  {id:"5",category_id:"dessert",name:"چیزکیک",description:"چیزکیک روز",price:145000,image_url:null,is_available:true,is_published:true,sort_order:5}
];
export default function App(){
  const [categories,setCategories]=useState<Category[]>(demoCategories);
  const [products,setProducts]=useState<Product[]>(demoProducts);
  const [extras,setExtras]=useState<Extra[]>([]);
  const [category,setCategory]=useState("همه");
  const [query,setQuery]=useState("");
  const [cart,setCart]=useState<CartLine[]>([]);
  const [customer,setCustomer]=useState("");
  const [coupon,setCoupon]=useState("");
  const [discount,setDiscount]=useState(0);
  const [notice,setNotice]=useState("");
  const [receipt,setReceipt]=useState<{code:string;total:number}|null>(null);
  const [user,setUser]=useState<any>(null);
  const [role,setRole]=useState<"admin"|"customer"|null>(null);
  const [showAuth,setShowAuth]=useState(false);
  const [showAdmin,setShowAdmin]=useState(false);
  const [showCart,setShowCart]=useState(false);
  const [showMusic,setShowMusic]=useState(false);
  const [showEvents,setShowEvents]=useState(false);
  const [events,setEvents]=useState<any[]>([]);
  const [loading,setLoading]=useState(false);
  const [clock,setClock]=useState(Date.now());
  useEffect(()=>{const timer=window.setInterval(()=>setClock(Date.now()),30000);return ()=>window.clearInterval(timer);},[]);

  const loadMenu=async()=>{
    if(!supabase)return;
    const [c,p,x]=await Promise.all([
      supabase.from("menu_categories").select("*").eq("is_published",true).order("sort_order"),
      supabase.from("menu_items").select("*,menu_item_extras(extra_id,extras(*)),product_discounts(*)").eq("is_published",true).eq("is_available",true).order("sort_order"),
      supabase.from("extras").select("*").eq("is_active",true)
    ]);
    if(!c.error&&c.data)setCategories(c.data);
    if(!p.error&&p.data)setProducts(p.data as Product[]);
    if(!x.error&&x.data)setExtras(x.data);
  };
  useEffect(()=>{
    void loadMenu();
    if(supabase){
      supabase.auth.getSession().then(({data})=>setUser(data.session?.user||null));
      const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>setUser(session?.user||null));
      return ()=>subscription.unsubscribe();
    }
  },[]);
  useEffect(()=>{if(!supabase||!user){setRole(null);return;}void supabase.from("profiles").select("role").eq("id",user.id).single().then(({data})=>setRole(data?.role==="admin"?"admin":"customer"));},[user]);
  const visible=products.filter(p=>(category==="همه"||p.category_id===category)&&p.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  const activePrice=(p:Product)=>{const now=clock;const d=(p.product_discounts||[]).filter(x=>x.is_active&&new Date(x.starts_at).getTime()<=now&&new Date(x.ends_at).getTime()>=now).sort((a,b)=>new Date(b.starts_at).getTime()-new Date(a.starts_at).getTime())[0];return d?(d.discount_type==="percent"?Math.max(0,p.price*(1-Math.min(100,Number(d.discount_value))/100)):Math.max(0,p.price-Number(d.discount_value))):p.price;};
  const total=cart.reduce((s,l)=>s+(l.quantity*activePrice(l.product))+l.extras.reduce((a,x)=>a+x.price,0),0);
  const finalTotal=Math.max(0,total-discount);
  const add=(p:Product)=>{setDiscount(0);setCoupon("");setCart(prev=>{const found=prev.find(x=>x.product.id===p.id);return found?prev.map(x=>x.product.id===p.id?{...x,quantity:x.quantity+1}:x):[...prev,{product:p,quantity:1,extras:[]}];});};
  const change=(id:string,d:number)=>{setDiscount(0);setCoupon("");setCart(prev=>prev.map(x=>x.product.id===id?{...x,quantity:x.quantity+d}:x).filter(x=>x.quantity>0));};
  const toggleExtra=(product:Product,extra:Extra)=>{setDiscount(0);setCoupon("");setCart(prev=>{const line=prev.find(l=>l.product.id===product.id);if(!line)return [...prev,{product,quantity:1,extras:[extra]}];return prev.map(l=>l.product.id===product.id?{...l,extras:l.extras.some(x=>x.id===extra.id)?l.extras.filter(x=>x.id!==extra.id):[...l.extras,extra]}:l);});};
  const applyCoupon=async()=>{
    if(!coupon.trim())return;
    if(!supabase){setNotice("برای اعتبارسنجی کد تخفیف ابتدا Supabase را متصل کنید.");return;}
    const {data,error}=await supabase.rpc("preview_cafe_coupon",{p_code:coupon.trim().toUpperCase(),p_subtotal:total});
    if(error){setNotice(error.message);return;}setDiscount(Number(data?.discount||0));setNotice(data?.message||"کد تخفیف اعمال شد.");
  };
  const submitOrder=async()=>{
    if(!customer.trim()||!cart.length)return;
    if(!supabase){setNotice("ثبت سفارش واقعی پس از اتصال پروژه Supabase فعال می‌شود.");return;}
    setLoading(true);setNotice("");
    const lines=cart.map(l=>({product_id:l.product.id,quantity:l.quantity,extra_ids:l.extras.map(x=>x.id)}));
    const {data,error}=await supabase.rpc("submit_cafe_order",{p_customer_name:customer.trim(),p_lines:lines,p_coupon_code:coupon.trim().toUpperCase()||null});
    if(error)setNotice(error.message);else{setReceipt({code:"در انتظار تأیید",total:finalTotal});setCart([]);setDiscount(0);setCoupon("");setShowCart(false);setNotice("سفارش شما ثبت شد و پس از بررسی کافه شماره سفارش دریافت می‌کند.");}
    setLoading(false);
  };
  const openEvents=async()=>{setShowEvents(true);if(supabase){const {data}=await supabase.from("cafe_events").select("*").eq("is_published",true).order("starts_at");setEvents(data||[]);}};
  const sendMusic=async(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();const fd=new FormData(e.currentTarget);if(!supabase){setNotice("برای ارسال پیشنهاد موسیقی، ابتدا Supabase را متصل کنید.");return;}const {error}=await supabase.rpc("submit_music_suggestion",{p_name:String(fd.get("name")),p_song:String(fd.get("song")),p_artist:String(fd.get("artist")||"")});setNotice(error?.message||"پیشنهاد شما ثبت شد.");setShowMusic(false);};
  if(showAdmin&&role==="admin")return <AdminPanel adminName={user?.user_metadata?.display_name||user?.email||"مدیر"} onClose={()=>setShowAdmin(false)}/>;
  return <main className="site-shell">
    <header className="topbar"><div className="brand"><img src={`${import.meta.env.BASE_URL}images/misu-logo.png`} alt="Misu"/><div><b>کافه رستوران میسو</b><small>MISU CAFE & RESTAURANT</small></div></div>
      <div className="top-actions"><button className="icon-action" onClick={()=>setShowMusic(true)} title="پیشنهاد موسیقی"><Music2 size={18}/></button><button className="icon-action" onClick={()=>void openEvents()} title="رویدادها"><CalendarDays size={18}/></button><button className="icon-action" onClick={()=>{setShowCart(true)}} title="سبد خرید"><ShoppingBag size={18}/><i>{cart.reduce((s,l)=>s+l.quantity,0)}</i></button>{role==="admin"?<button className="admin-link" onClick={()=>setShowAdmin(true)}><ShieldCheck size={16}/> مدیریت</button>:<button className="icon-action" onClick={()=>setShowAuth(true)} title="حساب کاربری"><UserRound size={18}/></button>}</div>
    </header>
    <section className="hero"><div className="hero-copy"><span className="eyebrow">A MOMENT FOR YOURSELF</span><h1>طعم لحظه‌های خوب</h1><p>به منوی کافه رستوران میسو خوش آمدید.</p><button className="hero-cta" onClick={()=>document.getElementById("menu")?.scrollIntoView({behavior:"smooth"})}>مشاهده منو</button></div><div className="hero-mark"><Coffee size={58}/></div></section>
    <section id="menu" className="menu-section"><div className="section-title"><div><span className="eyebrow">OUR MENU</span><h2>منوی میسو</h2></div><div className="searchbox"><Search size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="جست‌وجوی محصول"/></div></div>
      <nav className="categories"><button className={category==="همه"?"active":""} onClick={()=>setCategory("همه")}>همه</button>{categories.map(c=><button key={c.id} className={category===c.id?"active":""} onClick={()=>setCategory(c.id)}>{c.name}</button>)}</nav>
      <div className="product-grid">{visible.map(p=><article className="product-card" key={p.id}><div className="product-art">{p.image_url?<img src={p.image_url} alt={p.name}/>:<Coffee size={32}/>}</div><div className="product-info"><h3>{p.name}</h3><p>{p.description}</p><div className="product-bottom"><strong>{(()=>{const now=clock;const d=(p.product_discounts||[]).filter(x=>x.is_active&&new Date(x.starts_at).getTime()<=now&&new Date(x.ends_at).getTime()>=now).sort((a,b)=>new Date(b.starts_at).getTime()-new Date(a.starts_at).getTime())[0];const price=d?(d.discount_type==="percent"?Math.max(0,p.price*(1-Math.min(100,Number(d.discount_value))/100)):Math.max(0,p.price-Number(d.discount_value))):p.price;return <>{d&&<del>{money(p.price)} </del>}{money(price)} <small>تومان</small></>})()}</strong><button className="add-button" onClick={()=>add(p)}><Plus size={17}/> افزودن</button></div>{(p.menu_item_extras||[]).length>0&&<details className="extra-picker"><summary>انتخاب افزودنی</summary>{p.menu_item_extras?.map(rel=>{const ex=(rel as any).extras as Extra|undefined;return ex&&<label key={ex.id}><input type="checkbox" checked={cart.find(l=>l.product.id===p.id)?.extras.some(x=>x.id===ex.id)||false} onChange={()=>toggleExtra(p,ex)}/>{ex.name} (+{money(ex.price)})</label>})}</details>}</div></article>)}</div>
    </section>
    <section className="about-section"><span className="eyebrow">ABOUT MISU</span><h2>کافه رستوران میسو</h2><p>جایی برای مکث، گفتگو و لذت بردن از طعم‌های خوب.</p><div>تهران، کارگر شمالی، بین صادقی و دکتر فاطمی، بازارچه لاله</div><div>021-86052055 · <a href="https://www.instagram.com/misu_cafe_rastaurant/" target="_blank" rel="noreferrer">@misu_cafe_rastaurant</a></div><div>مدیریت: 09121988440</div></section>
    <footer className="site-footer">Misu Cafe · کافه رستوران میسو</footer>
    {!isSupabaseConfigured&&<div className="setup-note">حالت پیش‌نمایش فعال است؛ محصولات نمونه‌اند. برای داده واقعی، اتصال Supabase لازم است.</div>}
    {showCart&&<div className="drawer-backdrop" onClick={()=>setShowCart(false)}><aside className="cart-drawer" onClick={e=>e.stopPropagation()}><div className="drawer-head"><h2>سبد خرید</h2><button onClick={()=>setShowCart(false)}><X/></button></div>{cart.length===0?<p className="muted">سبد خرید خالی است.</p>:cart.map(l=><div className="cart-row" key={l.product.id}><div><b>{l.product.name}</b><small>{l.extras.map(x=>x.name).join("، ")}</small><span>{money(l.quantity*activePrice(l.product)+l.extras.reduce((s,x)=>s+x.price,0))} تومان</span></div><div className="stepper"><button onClick={()=>change(l.product.id,-1)}><Minus size={15}/></button><b>{money(l.quantity)}</b><button onClick={()=>change(l.product.id,1)}><Plus size={15}/></button></div></div>)}<div className="coupon-row"><input value={coupon} onChange={e=>{setCoupon(e.target.value);setDiscount(0);}} placeholder="کد تخفیف"/><button onClick={()=>void applyCoupon()}>اعمال</button></div>{discount>0&&<p className="discount-line">تخفیف: {money(discount)} تومان</p>}<div className="cart-total"><span>مجموع قابل پرداخت</span><b>{money(finalTotal)} تومان</b></div><label className="customer-field">نام مشتری<input value={customer} onChange={e=>setCustomer(e.target.value)} placeholder="نام خود را وارد کنید"/></label><button className="primary-button" disabled={!cart.length||!customer.trim()||loading} onClick={()=>void submitOrder()}>{loading?"در حال ثبت…":"ثبت سفارش"}</button>{notice&&<p className="notice">{notice}</p>}</aside></div>}
    {showAuth&&<div className="drawer-backdrop" onClick={()=>setShowAuth(false)}><div onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setShowAuth(false)}><X/></button><AuthPanel onDone={()=>setShowAuth(false)}/></div></div>}
    {showMusic&&<div className="drawer-backdrop" onClick={()=>setShowMusic(false)}><form className="auth-card" onSubmit={sendMusic} onClick={e=>e.stopPropagation()}><button type="button" className="modal-close" onClick={()=>setShowMusic(false)}><X/></button><h2>پیشنهاد موسیقی</h2><label>نام شما<input name="name" required/></label><label>نام آهنگ<input name="song" required/></label><label>خواننده<input name="artist"/></label><button className="primary-button">ارسال پیشنهاد</button></form></div>}
    {showEvents&&<div className="drawer-backdrop" onClick={()=>setShowEvents(false)}><div className="auth-card" onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setShowEvents(false)}><X/></button><h2>رویدادهای Misu</h2>{events.length?events.map(ev=><EventSignup key={ev.id} event={ev}/>):<p className="muted">در حال حاضر رویداد منتشرشده‌ای وجود ندارد.</p>}</div></div>}
    {receipt&&<div className="receipt-modal"><div className="receipt-actions"><b>سفارش ثبت شد</b><button onClick={()=>setReceipt(null)}>بستن</button></div><div className="receipt-note">کد پیگیری موقت: {receipt.code}<br/>مبلغ: {money(receipt.total)} تومان<br/>پس از تأیید کافه، شماره سفارش اختصاص داده می‌شود.</div></div>}
  </main>;
}

function EventSignup({event}:{event:any}){
 const [msg,setMsg]=useState("");
 const submit=async(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();if(!supabase)return;const fd=new FormData(e.currentTarget);const {error}=await supabase.rpc("register_cafe_event",{p_event_id:event.id,p_name:String(fd.get("name")),p_phone:String(fd.get("phone")),p_count:Number(fd.get("count")||1)});setMsg(error?.message||"ثبت‌نام شما انجام شد.");};
 return <div className="event-row"><b>{event.title}</b><p>{event.description}</p><small>{new Intl.DateTimeFormat("fa-IR",{dateStyle:"full",timeStyle:"short",timeZone:"Asia/Tehran"}).format(new Date(event.starts_at))}</small><form className="event-form" onSubmit={submit}><input name="name" placeholder="نام و نام خانوادگی" required/><input name="phone" placeholder="شماره تماس" required/><input name="count" type="number" min="1" max="20" defaultValue="1"/><button className="primary-button">ثبت‌نام</button></form>{msg&&<small>{msg}</small>}</div>;
}
