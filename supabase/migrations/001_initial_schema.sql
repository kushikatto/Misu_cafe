-- Misu Cafe v2 clean database schema. Run only in the NEW Supabase project.
create extension if not exists pgcrypto;

create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 display_name text,
 role text not null default 'customer' check (role in ('admin','customer')),
 created_at timestamptz not null default now()
);
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.profiles(id,display_name,role) values(new.id,coalesce(new.raw_user_meta_data->>'display_name',''), 'customer')
 on conflict(id) do nothing;
 return new;
end; $$;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();

create or replace function public.is_admin() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin');
$$;

create table public.menu_categories (
 id uuid primary key default gen_random_uuid(), name text not null, description text,
 sort_order int not null default 0, is_published boolean not null default true, created_at timestamptz not null default now()
);
create table public.menu_items (
 id uuid primary key default gen_random_uuid(), category_id uuid references public.menu_categories(id) on delete set null,
 name text not null, description text, price numeric(12,2) not null check(price>=0), image_url text,
 is_available boolean not null default true, is_published boolean not null default true,
 sort_order int not null default 0, created_at timestamptz not null default now()
);
create table public.extras (
 id uuid primary key default gen_random_uuid(), name text not null, price numeric(12,2) not null default 0 check(price>=0),
 is_active boolean not null default true, created_at timestamptz not null default now()
);
create table public.menu_item_extras (
 menu_item_id uuid not null references public.menu_items(id) on delete cascade,
 extra_id uuid not null references public.extras(id) on delete cascade, primary key(menu_item_id,extra_id)
);
create table public.product_discounts (
 id uuid primary key default gen_random_uuid(),
 menu_item_id uuid not null references public.menu_items(id) on delete cascade,
 discount_type text not null check(discount_type in ('fixed','percent')),
 discount_value numeric(12,2) not null check(discount_value>0),
 starts_at timestamptz not null,
 ends_at timestamptz not null,
 is_active boolean not null default true,
 created_at timestamptz not null default now(),
 check(ends_at>starts_at)
);
create table public.coupons (
 id uuid primary key default gen_random_uuid(), code text not null unique,
 discount_type text not null check(discount_type in ('fixed','percent')), discount_value numeric(12,2) not null check(discount_value>0),
 starts_at timestamptz, ends_at timestamptz, usage_limit int, usage_count int not null default 0,
 is_active boolean not null default true, created_at timestamptz not null default now()
);
create table public.orders (
 id uuid primary key default gen_random_uuid(), customer_name text not null,
 status text not null default 'pending' check(status in ('pending','approved','paid','cancelled')),
 order_number bigint unique, total numeric(12,2) not null default 0 check(total>=0),
 discount_total numeric(12,2) not null default 0, coupon_code text,
 cash_amount numeric(12,2) not null default 0, card_amount numeric(12,2) not null default 0,
 payment_type text check(payment_type in ('cash','card','mixed')),
 created_at timestamptz not null default now(), approved_at timestamptz, paid_at timestamptz
);
create sequence public.cafe_order_number_seq;
create table public.order_items (
 id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete cascade,
 menu_item_id uuid references public.menu_items(id) on delete set null, item_name text not null,
 quantity int not null check(quantity>0), unit_price numeric(12,2) not null check(unit_price>=0),
 line_total numeric(12,2) not null check(line_total>=0)
);
create table public.order_item_extras (
 id uuid primary key default gen_random_uuid(), order_item_id uuid not null references public.order_items(id) on delete cascade,
 extra_name text not null, extra_price numeric(12,2) not null default 0
);
create table public.cafe_events (
 id uuid primary key default gen_random_uuid(), title text not null, description text,
 starts_at timestamptz not null, capacity int, price numeric(12,2) not null default 0,
 is_published boolean not null default false, created_at timestamptz not null default now()
);
create table public.event_registrations (
 id uuid primary key default gen_random_uuid(), event_id uuid not null references public.cafe_events(id) on delete cascade,
 customer_name text not null, phone text not null, attendee_count int not null default 1 check(attendee_count>0),
 created_at timestamptz not null default now()
);
create table public.music_suggestions (
 id uuid primary key default gen_random_uuid(), customer_name text not null, song_title text not null,
 artist text, created_at timestamptz not null default now()
);
create index menu_items_category_idx on public.menu_items(category_id,sort_order);
create index orders_created_idx on public.orders(created_at desc);
create index order_items_order_idx on public.order_items(order_id);

-- RLS on every table.
do $$ declare t text; begin
 foreach t in array array['profiles','menu_categories','menu_items','extras','menu_item_extras','product_discounts','coupons','orders','order_items','order_item_extras','cafe_events','event_registrations','music_suggestions'] loop
  execute format('alter table public.%I enable row level security',t);
 end loop;
end $$;

-- Profiles: users may read/update only their own non-role fields; admins can manage.
create policy "profile self read" on public.profiles for select to authenticated using(id=(select auth.uid()) or public.is_admin());
create policy "profile self update" on public.profiles for update to authenticated using(id=(select auth.uid())) with check(id=(select auth.uid()) and role='customer');
create policy "admin profiles all" on public.profiles for all to authenticated using(public.is_admin()) with check(public.is_admin());

-- Public published menu and event data.
create policy "public categories" on public.menu_categories for select to anon,authenticated using(is_published or public.is_admin());
create policy "public menu items" on public.menu_items for select to anon,authenticated using((is_published and is_available) or public.is_admin());
create policy "public active extras" on public.extras for select to anon,authenticated using(is_active or public.is_admin());
create policy "public active product discounts" on public.product_discounts for select to anon,authenticated using(is_active and starts_at<=now() and ends_at>=now() or public.is_admin());
create policy "public item extras" on public.menu_item_extras for select to anon,authenticated using(exists(select 1 from public.menu_items m where m.id=menu_item_id and m.is_published and m.is_available) or public.is_admin());
create policy "public published events" on public.cafe_events for select to anon,authenticated using(is_published or public.is_admin());

-- Admin-only direct table management.
do $$ declare t text; begin
 foreach t in array array['menu_categories','menu_items','extras','menu_item_extras','product_discounts','coupons','cafe_events','event_registrations','music_suggestions','orders','order_items','order_item_extras'] loop
  execute format('create policy "admin manage %1$s" on public.%1$I for all to authenticated using(public.is_admin()) with check(public.is_admin())',t);
 end loop;
end $$;

-- No public select on private records. The RPCs below are the only public write paths.
create or replace function public.preview_cafe_coupon(p_code text,p_subtotal numeric)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.coupons%rowtype; d numeric;
begin
 select * into c from public.coupons where code=upper(trim(p_code)) and is_active and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>=now()) and (usage_limit is null or usage_count<usage_limit);
 if not found then return jsonb_build_object('discount',0,'message','کد تخفیف معتبر نیست'); end if;
 if c.discount_type='percent' then d:=round(least(p_subtotal,p_subtotal*c.discount_value/100),2); else d:=least(p_subtotal,c.discount_value); end if;
 return jsonb_build_object('discount',d,'message','کد تخفیف قابل استفاده است');
end; $$;

create or replace function public.submit_cafe_order(p_customer_name text,p_lines jsonb,p_coupon_code text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_order uuid; v_line jsonb; v_product public.menu_items%rowtype; v_extra public.extras%rowtype;
 v_qty int; v_line_id uuid; v_base numeric; v_extra_sum numeric; v_subtotal numeric:=0; v_discount numeric:=0; v_product_discount public.product_discounts%rowtype; v_product_discount_amount numeric:=0;
 v_coupon public.coupons%rowtype; v_extra_id uuid;
begin
 if length(trim(coalesce(p_customer_name,'')))<2 then raise exception 'نام مشتری معتبر نیست'; end if;
 if p_lines is null or jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines)=0 then raise exception 'سبد خرید خالی است'; end if;
 if jsonb_array_length(p_lines)>100 then raise exception 'تعداد ردیف‌های سفارش بیش از حد مجاز است'; end if;
 insert into public.orders(customer_name,status,total) values(trim(p_customer_name),'pending',0) returning id into v_order;
 for v_line in select * from jsonb_array_elements(p_lines) loop
  select * into v_product from public.menu_items where id=(v_line->>'product_id')::uuid and is_available and is_published for share;
  if not found then raise exception 'یکی از محصولات دیگر موجود نیست'; end if;
  v_qty:=greatest(1,least(50,(v_line->>'quantity')::int));
  v_base:=v_product.price; v_extra_sum:=0; v_product_discount_amount:=0;
  select * into v_product_discount from public.product_discounts where menu_item_id=v_product.id and is_active and starts_at<=now() and ends_at>=now() order by starts_at desc, created_at desc limit 1;
  if found then
   if v_product_discount.discount_type='percent' then v_product_discount_amount:=round(v_base*least(v_product_discount.discount_value,100)/100,2);
   else v_product_discount_amount:=least(v_base,v_product_discount.discount_value); end if;
   v_base:=greatest(0,v_base-v_product_discount_amount);
  end if;
  insert into public.order_items(order_id,menu_item_id,item_name,quantity,unit_price,line_total)
  values(v_order,v_product.id,v_product.name,v_qty,v_base,v_base*v_qty) returning id into v_line_id;
  if jsonb_typeof(coalesce(v_line->'extra_ids','[]'::jsonb))='array' then
   for v_extra_id in select distinct value::text::uuid from jsonb_array_elements_text(coalesce(v_line->'extra_ids','[]'::jsonb)) loop
    select e.* into v_extra from public.extras e join public.menu_item_extras me on me.extra_id=e.id
     where e.id=v_extra_id and me.menu_item_id=v_product.id and e.is_active;
    if not found then raise exception 'افزودنی انتخاب‌شده برای این محصول مجاز نیست'; end if;
    insert into public.order_item_extras(order_item_id,extra_name,extra_price) values(v_line_id,v_extra.name,v_extra.price);
    v_extra_sum:=v_extra_sum+v_extra.price;
   end loop;
  end if;
  update public.order_items set line_total=(v_base*v_qty)+v_extra_sum where id=v_line_id;
  v_subtotal:=v_subtotal+(v_base*v_qty)+v_extra_sum;
 end loop;
 if nullif(trim(coalesce(p_coupon_code,'')),'') is not null then
  select * into v_coupon from public.coupons where code=upper(trim(p_coupon_code)) and is_active
   and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>=now())
   and (usage_limit is null or usage_count<usage_limit) for update;
  if not found then raise exception 'کد تخفیف معتبر یا قابل استفاده نیست'; end if;
  if v_coupon.discount_type='percent' then v_discount:=round(least(v_subtotal,v_subtotal*v_coupon.discount_value/100),2);
  else v_discount:=least(v_subtotal,v_coupon.discount_value); end if;
  update public.coupons set usage_count=usage_count+1 where id=v_coupon.id;
 end if;
 update public.orders set total=v_subtotal-v_discount,discount_total=v_discount,coupon_code=nullif(upper(trim(coalesce(p_coupon_code,''))),'') where id=v_order;
 return v_order;
exception when others then
 raise;
end; $$;

create or replace function public.approve_cafe_order(p_order_id uuid)
returns bigint language plpgsql security definer set search_path='' as $$
declare n bigint;
begin
 if not public.is_admin() then raise exception 'دسترسی مدیر لازم است'; end if;
 update public.orders set status='approved',approved_at=now(),order_number=nextval('public.cafe_order_number_seq')
 where id=p_order_id and status='pending' and order_number is null returning order_number into n;
 if n is null then raise exception 'سفارش در وضعیت قابل تأیید نیست'; end if;
 return n;
end; $$;

create or replace function public.settle_cafe_order(p_order_id uuid,p_cash_amount numeric,p_card_amount numeric)
returns void language plpgsql security definer set search_path='' as $$
declare v_total numeric;
begin
 if not public.is_admin() then raise exception 'دسترسی مدیر لازم است'; end if;
 select total into v_total from public.orders where id=p_order_id and status='approved' for update;
 if not found then raise exception 'ابتدا سفارش باید تأیید شود'; end if;
 if p_cash_amount<0 or p_card_amount<0 or round(p_cash_amount+p_card_amount,2)<>round(v_total,2) then raise exception 'مجموع پرداخت نقدی و کارت باید برابر مبلغ سفارش باشد'; end if;
 update public.orders set status='paid',cash_amount=p_cash_amount,card_amount=p_card_amount,
 payment_type=case when p_cash_amount>0 and p_card_amount>0 then 'mixed' when p_cash_amount>0 then 'cash' else 'card' end,paid_at=now()
 where id=p_order_id;
end; $$;

create or replace function public.cancel_cafe_order(p_order_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'دسترسی مدیر لازم است'; end if;
 update public.orders set status='cancelled' where id=p_order_id and status in ('pending','approved');
 if not found then raise exception 'سفارش قابل لغو نیست'; end if;
end; $$;

create or replace function public.submit_music_suggestion(p_name text,p_song text,p_artist text default '')
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
 if length(trim(coalesce(p_name,'')))<2 or length(trim(coalesce(p_song,'')))<1 then raise exception 'نام و نام آهنگ الزامی است'; end if;
 insert into public.music_suggestions(customer_name,song_title,artist) values(trim(p_name),trim(p_song),nullif(trim(coalesce(p_artist,'')),'')) returning id into v_id;
 return v_id;
end; $$;

create or replace function public.register_cafe_event(p_event_id uuid,p_name text,p_phone text,p_count int default 1)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_capacity int; v_taken int;
begin
 if length(trim(coalesce(p_name,'')))<2 or length(trim(coalesce(p_phone,'')))<7 or p_count<1 or p_count>20 then raise exception 'اطلاعات ثبت‌نام معتبر نیست'; end if;
 select capacity into v_capacity from public.cafe_events where id=p_event_id and is_published for update;
 if not found then raise exception 'رویداد در دسترس نیست'; end if;
 select coalesce(sum(attendee_count),0) into v_taken from public.event_registrations where event_id=p_event_id;
 if v_capacity is not null and v_taken+p_count>v_capacity then raise exception 'ظرفیت رویداد تکمیل شده است'; end if;
 insert into public.event_registrations(event_id,customer_name,phone,attendee_count) values(p_event_id,trim(p_name),trim(p_phone),p_count) returning id into v_id;
 return v_id;
end; $$;

grant execute on function public.preview_cafe_coupon(text,numeric) to anon,authenticated;
grant execute on function public.submit_cafe_order(text,jsonb,text) to anon,authenticated;
grant execute on function public.submit_music_suggestion(text,text,text) to anon,authenticated;
grant execute on function public.register_cafe_event(uuid,text,text,int) to anon,authenticated;
grant execute on function public.approve_cafe_order(uuid) to authenticated;
grant execute on function public.settle_cafe_order(uuid,numeric,numeric) to authenticated;
grant execute on function public.cancel_cafe_order(uuid) to authenticated;
-- Table privileges plus RLS: authenticated admins can manage private tables; anon cannot.
grant select on public.menu_categories, public.menu_items, public.extras, public.menu_item_extras, public.product_discounts, public.cafe_events to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on public.orders, public.order_items, public.order_item_extras, public.coupons, public.event_registrations, public.music_suggestions from anon;
notify pgrst,'reload schema';


-- First administrator bootstrap (run manually after creating the admin account):
-- update public.profiles set role='admin' where id='AUTH_USER_UUID';
