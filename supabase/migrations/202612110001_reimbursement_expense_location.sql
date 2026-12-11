alter table public.reimbursement_claims
  add column if not exists expense_company_id uuid references public.companies(id) on delete restrict,
  add column if not exists expense_site_id uuid references public.sites(id) on delete restrict;

update public.reimbursement_claims
set expense_company_id = company_id,
    expense_site_id = site_id
where expense_company_id is null;

create index if not exists reimbursement_claims_expense_company_idx
  on public.reimbursement_claims (expense_company_id);

create index if not exists reimbursement_claims_expense_site_idx
  on public.reimbursement_claims (expense_site_id);
