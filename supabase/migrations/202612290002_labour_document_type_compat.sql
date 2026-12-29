-- Keep legacy Labour document values while aligning the database with the
-- selectable values exposed by lib/labour/constants.ts.
-- NOT VALID preserves any historical rows while enforcing all new uploads.
alter table public.labour_documents
  drop constraint if exists labour_documents_type_check;

alter table public.labour_documents
  add constraint labour_documents_type_check check (document_type in (
    'Aadhaar', 'Aadhaar Card', 'Aadhaar Front', 'Aadhaar Back',
    'PAN', 'Voter ID', 'Driving Licence', 'Bank Passbook', 'ESIC Card',
    'PF / UAN', 'Bank Proof', 'Photo', 'UAN Card', 'ESI Card',
    'Police Verification', 'Medical Certificate', 'Skill Certificate',
    'Experience Certificate', 'Other'
  )) not valid;
