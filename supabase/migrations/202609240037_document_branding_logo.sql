begin;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('branding-assets','branding-assets',false,2097152,array['image/png'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

commit;
