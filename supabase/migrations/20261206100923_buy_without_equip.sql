-- 상점: 사도 바로 착용하지 않음 (화면에서 '골랐어요' 로 두고 저장해야 착용) → 남은 포인트
create or replace function public.buy_shop_item(p_item text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  it    public.shop_items;
begin
  if v_uid is null or not public.is_account_active() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into it from public.shop_items where id = p_item and active;
  if it.id is null then
    raise exception 'item_not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.user_items where user_id = v_uid and item_id = it.id) then
    raise exception 'already_owned' using errcode = 'P0001';
  end if;
  insert into public.wallets (user_id) values (v_uid) on conflict do nothing;
  if (select balance from public.wallets where user_id = v_uid for update) < it.price then
    raise exception 'not_enough_blocks' using errcode = 'P0001';
  end if;
  if it.price > 0 then
    perform private.give_blocks(v_uid, -it.price, 'purchase', null, null, it.id);
  end if;
  insert into public.user_items (user_id, item_id) values (v_uid, it.id);
  return (select balance from public.wallets where user_id = v_uid);
end;
$$;
