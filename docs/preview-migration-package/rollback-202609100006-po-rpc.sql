-- Preview-only rollback preparation. Execute only after capturing the exact
-- current definition and grants, and only after explicit approval.
-- Do not use against Production.

-- The rollback must restore the captured function definition byte-for-byte.
-- This file intentionally refuses to invent or substitute a definition.
do $$
begin
  raise exception 'Restore the separately captured Preview PO RPC definition and grants; no guessed rollback is permitted.' using errcode = '55000';
end $$;
