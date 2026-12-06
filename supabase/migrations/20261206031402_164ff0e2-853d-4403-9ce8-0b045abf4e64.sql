create table public.identity_verifications (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id), document_type text not null check (document_type in ('id_card','passport')), front_path text not null, back_path text, status text not null default 'pending' check (status in ('pending','approved','reupload')), review_note text, reviewed_by uuid, reviewed_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
grant select on public.identity_verifications to authenticated;
grant all on public.identity_verifications to service_role;
alter table public.identity_verifications enable row level security;
create policy identity_verifications_read on public.identity_verifications for select to authenticated using (user_id = (select auth.uid()) or public.can_support((select auth.uid())));
create index identity_verifications_user_idx on public.identity_verifications(user_id,created_at desc);
create unique index identity_verifications_active_idx on public.identity_verifications(user_id) where status in ('pending','approved');
create trigger identity_verifications_updated before update on public.identity_verifications for each row execute function public.touch_updated_at();
create policy kyc_documents_read on storage.objects for select to authenticated using (bucket_id = 'kyc-documents' and ((storage.foldername(name))[1] = (select auth.uid())::text or public.can_support((select auth.uid()))));
create policy kyc_documents_upload on storage.objects for insert to authenticated with check (bucket_id = 'kyc-documents' and (storage.foldername(name))[1] = (select auth.uid())::text and not exists (select 1 from public.identity_verifications where user_id = (select auth.uid()) and status in ('pending','approved')));
create policy kyc_documents_remove_unsubmitted on storage.objects for delete to authenticated using (bucket_id = 'kyc-documents' and (storage.foldername(name))[1] = (select auth.uid())::text and not exists (select 1 from public.identity_verifications where front_path = name or back_path = name));
create function public.submit_identity_verification(_document_type text, _front_path text, _back_path text default null) returns uuid language plpgsql security definer set search_path = public as $$
declare _id uuid; _user uuid := auth.uid();
begin
 if _user is null then raise exception 'AUTH|Please sign in.'; end if;
 perform 1 from public.profiles where id = _user for update;
 if not found then raise exception 'ACCOUNT|Account not found.'; end if;
 if exists(select 1 from public.identity_verifications where user_id = _user and status in ('pending','approved')) then raise exception 'KYC_PENDING|Your verification is already pending or approved.'; end if;
 if _document_type is null or _document_type not in ('id_card','passport') then raise exception 'DOCUMENT|Choose an ID card or passport.'; end if;
 if _document_type = 'id_card' and coalesce(_back_path,'') = '' then raise exception 'DOCUMENT|Upload both sides of your ID card.'; end if;
 if _front_path is null or split_part(_front_path,'/',1) <> _user::text or not exists(select 1 from storage.objects where bucket_id = 'kyc-documents' and name = _front_path) then raise exception 'DOCUMENT|Upload your identity document first.'; end if;
 if _back_path is not null and (split_part(_back_path,'/',1) <> _user::text or not exists(select 1 from storage.objects where bucket_id = 'kyc-documents' and name = _back_path) or _back_path = _front_path) then raise exception 'DOCUMENT|Upload a separate back image.'; end if;
 insert into public.identity_verifications(user_id,document_type,front_path,back_path) values(_user,_document_type,_front_path,_back_path) returning id into _id;
 return _id;
end $$;
revoke all on function public.submit_identity_verification(text,text,text) from public,anon;
grant execute on function public.submit_identity_verification(text,text,text) to authenticated;
create function public.admin_review_identity(_id uuid, _decision text, _note text default null) returns void language plpgsql security definer set search_path = public as $$
declare _row public.identity_verifications%rowtype;
begin
 if auth.uid() is null or not public.can_support(auth.uid()) then raise exception 'FORBIDDEN|Only identity review staff may do this.'; end if;
 if _decision is null or _decision not in ('approved','reupload') then raise exception 'DECISION|Choose approve or request re-upload.'; end if;
 if _decision = 'reupload' and length(trim(coalesce(_note,''))) < 3 then raise exception 'NOTE|Explain what needs to be uploaded again.'; end if;
 if length(coalesce(_note,'')) > 1000 then raise exception 'NOTE|Keep the note under 1000 characters.'; end if;
 select * into _row from public.identity_verifications where id = _id for update;
 if not found then raise exception 'NOT_FOUND|Verification not found.'; end if;
 if _row.status <> 'pending' then raise exception 'REVIEWED|This verification was already reviewed.'; end if;
 update public.identity_verifications set status = _decision, review_note = nullif(trim(_note),''), reviewed_by = auth.uid(), reviewed_at = now() where id = _id;
 perform public._audit('review_identity','identity_verification',_id::text,jsonb_build_object('decision',_decision,'note',_note));
 perform public._notify(_row.user_id,'identity',case when _decision = 'approved' then 'Identity verified' else 'Identity document re-upload needed' end,coalesce(nullif(trim(_note),''),'Your identity verification has been approved.'));
end $$;
revoke all on function public.admin_review_identity(uuid,text,text) from public,anon;
grant execute on function public.admin_review_identity(uuid,text,text) to authenticated;