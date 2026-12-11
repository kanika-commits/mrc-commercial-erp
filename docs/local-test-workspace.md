# Local TEST workspace setup

This is a manual, TEST-project-only setup guide. Nothing in this document is executed by the repository or test suite.

The application resolves a request host through `organization_domains.hostname`, requires that mapping to have `status = 'active'`, then requires the mapped row in `organizations` to have `status = 'active'`. The login page calls `/api/branding`; an unknown or inactive host therefore produces the intentional “Workspace unavailable” screen and a 404 branding response.

## 1. Create a synthetic TEST auth user

In the separate TEST Supabase project only, create a test user through the Supabase Auth dashboard. Use a synthetic address such as `local-owner@example.test`; do not reuse a real user or production credential. Record only that user’s UUID. Do not put the password in this repository or in shell history.

## 2. Run the SQL below against TEST only

Use the TEST project’s SQL editor or its private database connection. Replace `TEST_AUTH_USER_UUID` with the UUID of the synthetic TEST auth user before execution. Do not run this against production or the original MRC project.

```sql
begin;

-- Synthetic organization ID; it is intentionally unrelated to any MRC ID.
insert into public.organizations (id, name, code, status)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'SiteQube Local Test', 'LOCAL_TEST', 'active')
on conflict (id) do update
set name = excluded.name, code = excluded.code, status = 'active';

-- This is the only tenant mapping needed for local hostname resolution.
insert into public.organization_domains
  (organization_id, hostname, slug, is_primary, status, verified_at)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'localhost', 'local-test', true, 'active', now())
on conflict (hostname) do update
set organization_id = excluded.organization_id,
    slug = excluded.slug,
    is_primary = true,
    status = 'active',
    verified_at = now();

-- The application account resolver needs an active profile, role, and assignment.
insert into public.profiles (id, email, full_name, status)
values ('TEST_AUTH_USER_UUID'::uuid, 'local-owner@example.test', 'Local Test Owner', 'active')
on conflict (id) do update
set email = excluded.email, full_name = excluded.full_name, status = 'active';

insert into public.organization_memberships
  (organization_id, user_id, membership_status, membership_type, is_primary)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'TEST_AUTH_USER_UUID'::uuid, 'active', 'member', true)
on conflict (organization_id, user_id) do update
set membership_status = 'active', membership_type = 'member', is_primary = true;

insert into public.user_access_assignments (user_id, organization_id, company_id, site_id)
select 'TEST_AUTH_USER_UUID'::uuid, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null
where not exists (
  select 1 from public.user_access_assignments
  where user_id = 'TEST_AUTH_USER_UUID'::uuid
    and organization_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    and company_id is null and site_id is null
);

insert into public.user_roles (user_id, role_id)
select 'TEST_AUTH_USER_UUID'::uuid, r.id
from public.roles r
where r.role_code = 'super_admin' and r.status = 'active'
  and not exists (
    select 1 from public.user_roles ur
    where ur.user_id = 'TEST_AUTH_USER_UUID'::uuid and ur.role_id = r.id
  );

commit;
```

Important: the assignment predicate above must use the same synthetic organization UUID. If the SQL editor reports that `profiles`, `user_access_assignments`, or `user_roles` has additional required columns in the TEST schema, stop and inspect that TEST schema before adding values; do not bypass the tenant resolver.

## 3. Run the clone locally

Keep the existing `.env.local` values unchanged. They must point to the separate TEST Supabase project, and their values must not be copied into source control or this guide.

Start the app normally, then open:

`http://localhost:3000/login`

The browser sends `Host: localhost`; `normalizeTrustedHost` removes only the port, so it matches the `localhost` mapping above. `/api/branding` should return the synthetic organization identity, even without an `organization_branding` row because the public route has a tenant-scoped fallback branding value.

After signing in with the synthetic TEST user, the login page calls `/api/admin/bootstrap`. The active profile, membership, assignment, active `super_admin` role, and active organization are required for that request.

## 4. Expected fail-closed behavior

`http://127.0.0.1:3000` is a different hostname and should remain unavailable unless separately mapped. Any unknown, disabled, ambiguous, malformed, or inactive organization mapping must continue to produce a rejected branding response. No query-parameter or hard-coded localhost bypass is supported.
