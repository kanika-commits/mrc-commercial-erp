# Historical-schema clean-install sequence

Review-only plan for the separate clone TEST project. It does not contain executable SQL and has not been applied.

Historical foundation: `b57751fb4faeb7f263f75efd5369391da352e2c7:supabase_schema.sql` (SHA-256 `ef3f728a8439e33cfaa56fb3194522034ac619d576f7128f6a18600d1aab6967`). The plan covers the 187 tracked migrations plus the four original untracked clone migrations. The separate candidate provisioning RPC is listed as a post-chain dependency, not part of the 191-file count.

## Phase gates

1. **Managed prerequisites:** TEST-managed `auth.users` and `storage.buckets` exist. The read-only TEST check confirmed PostgreSQL 17.12 exposes `pg_catalog.gen_random_uuid()`, so `202606170001_create_deleted_records_audit.sql` has no separate UUID/crypto-extension gate for that function. Other extension declarations and provider-managed objects remain independently reviewed below.
2. **Historical core:** load the reviewed historical public core only after checking its 33-table scope, 106 grants, and 6 RLS enablements against the clone foundation. It has no functions, triggers, or policies.
3. **Incremental schema:** process migrations in lexical timestamp order only after the historical core and extension gate pass. Each row below identifies additional prerequisites and source markers.
4. **Tenant/security deltas:** apply the four original untracked tenant migrations, then the candidate `202611260002_provision_organization_control_plane.sql` only after all parent tables and security contracts exist.
5. **Synthetic seeds:** apply only the seven reference/permission seed candidates after idempotence and scope review.
6. **Backfills:** omit the five historical backfill/repair migrations on an empty TEST database unless a separate reviewed data migration is required.
7. **Verification stop:** inspect final grants, revokes, RLS policies, functions, triggers, managed Storage policies, and migration history before any synthetic login seed.

## Per-file disposition

| File | Phase/disposition | Required prerequisite | Source evidence |
|---|---|---|---|
| `202606170001_create_deleted_records_audit.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | TEST evidence: `pg_catalog.gen_random_uuid()` exists on PostgreSQL 17.12 |
| `202606170002_create_work_order_drive_folders.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite |
| `202606180001_add_file_path_to_ra_bill_documents.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202606190001_create_work_order_changes.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202606190002_add_work_order_change_values.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202606230001_add_vendor_drive_folder_fields.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202606230002_create_hr_phase1_schema.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202606230003_align_reimbursement_amount_fields.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202606230004_add_reimbursement_drive_sync_fields.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202606260001_create_vendor_audit_logs.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite |
| `202606260002_backfill_vendor_audit_logs.sql` | historical-backfill-omit-on-empty | existing business rows; omit for blank TEST | existing-row write/repair marker |
| `202607180001_create_employee_documents.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference; UUID extension prerequisite; RLS/grant review |
| `202607180002_add_employee_profile_photos.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference |
| `202607190001_add_employee_personal_contact_fields.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202607200001_expand_hr_employee_profile_foundation.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202607200002_employee_identity_compliance_documents.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference; UUID extension prerequisite |
| `202607200003_create_employee_employment_history.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202607200004_create_employee_salary_history.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202607200005_create_erp_audit_logs.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202607200006_create_employee_import_foundation.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202607210001_create_employee_document_import.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202607220001_create_employee_attendance.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202607220002_seed_hr_departments_designations.sql` | idempotent-reference-permission-seed-review | parent schema plus synthetic-only/idempotence review | reference or permission write |
| `202607230001_create_labour_contractor_foundation.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference; UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202607240001_create_labour_operations_v1.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202607240002_create_labour_attendance_import.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202607250001_create_labour_management_v2.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference; UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202607250002_fix_labour_policy_and_contractor_edit.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202607250003_labour_phase1_navigation_permission_upload_fix.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference |
| `202607250004_daily_work_progress_foundation.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202607270001_create_labour_site_in.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202607270002_add_labour_attendance_half_sessions.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202607280001_create_labour_daily_submissions.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202607280002_create_labour_muster_configuration.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202607280003_create_labour_organization_configuration.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202607280004_add_labour_workers_import_permission.sql` | idempotent-reference-permission-seed-review | parent schema plus synthetic-only/idempotence review | reference or permission write |
| `202607280005_extend_employee_profile_link_audit_actions.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202607290001_labour_engineer_groups_phase2.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202607290002_fix_employee_import_row_reference.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review |
| `202607290003_create_labour_site_in_engineer_assignments.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202607290004_expand_labour_trade_master.sql` | idempotent-reference-permission-seed-review | parent schema plus synthetic-only/idempotence review | reference or permission write |
| `202607300001_add_labour_attendance_system_policy.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202607300002_add_labour_temporary_team_employee_owner.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202607300003_add_labour_attendance_bonus_minutes.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202607300004_engineer_scope_labour_daily_submissions.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202607300005_site_wise_muster_workflow_configuration.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202607310001_site_level_labour_attendance_system.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | RLS/grant review |
| `202607310002_labour_originating_attendance_system.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | RLS/grant review |
| `202607310003_create_employee_attendance_policies.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202607310004_system_generated_employee_codes.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202607310005_employee_attendance_policy_layers.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202608010001_add_standalone_hr_master_policy_permissions.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | RLS/grant review |
| `202608010002_labour_aadhaar_format_unique.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202608010003_rename_labour_work_work_order_type.sql` | historical-backfill-omit-on-empty | existing business rows; omit for blank TEST | existing-row write/repair marker |
| `202608060001_create_user_session_activity.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202608070001_add_active_since_to_user_session_activity.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202608070002_add_labour_reactivation_rpc.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review |
| `202608080001_add_employee_attendance_approval_module.sql` | idempotent-reference-permission-seed-review | parent schema plus synthetic-only/idempotence review | reference or permission write |
| `202608080010_procurement_phase1_foundation.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202608080011_procurement_item_type_group_approved_makes.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202608100001_create_employee_attendance_daily_submissions.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202608100002_employee_attendance_policy_site_scope.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | RLS/grant review |
| `202608100003_add_hr_attendance_register_permission.sql` | idempotent-reference-permission-seed-review | parent schema plus synthetic-only/idempotence review | reference or permission write |
| `202608100012_procurement_requisition_atomic_writes.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202608110001_site_hr_assignments.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202608110002_procurement_indent_layered_approval.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202608110003_procurement_indent_approval_configuration_rpc.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202608110004_procurement_indent_layered_approval_rpcs.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202608110005_procurement_indent_approval_edit_rpc.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202608110006_procurement_requisition_documents.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference; UUID extension prerequisite; RLS/grant review |
| `202608110009_procurement_requisition_line_attachments.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202608120010_procurement_requisition_line_requested_by.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202608120011_procurement_requisition_requested_by_site_scope.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202608120012_user_notifications.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202608120013_procurement_requisition_line_approval_foundation.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202608120014_procurement_requisition_line_approval_submission.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202608120015_procurement_requisition_line_approval_actions.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202608120016_procurement_requisition_line_approval_edit.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202608120017_procurement_requisition_shared_site_scope.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202608120018_procurement_requisition_optional_purpose.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202608120019_procurement_requisition_line_purpose.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202608130001_labour_attendance_date_documents.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference; UUID extension prerequisite; RLS/grant review |
| `202608130002_purchase_requisition_activity_events.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202608130003_purchase_requisition_transactional_activity.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference; UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202608140001_labour_attendance_submission_snapshots.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202608150001_labour_attendance_submission_date_status.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202608150002_labour_muster_configuration_lock_hours.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202608180001_labour_attendance_historical_eligibility.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202608190002_procurement_po_master_data.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202608190003_vendor_master_atomic_create.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202608190004_procurement_po_billing_address_contacts.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202608190005_procurement_vendor_missing_fields_atomic.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202608190006_procurement_site_delivery_locations.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202608190007_labour_daily_wage_work_order_compatibility.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review |
| `202608190008_labour_daily_wage_manual_rate.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review |
| `202608190009_procurement_gstin_address_master.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review |
| `202608190010_procurement_delivery_location_contacts.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202608190011_procurement_address_contacts.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202608190012_procurement_delivery_address_fields.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202608190013_procurement_delivery_company_identity.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202608190015_procurement_standard_po_terms_unique.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202608210001_hr_employee_atomic_transfer.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202608210005_labour_attendance_historical_access.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202608220001_attendance_historical_access_site_scope.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202608220002_attendance_historical_access_types.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202608220004_labour_bulk_hard_delete.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202608220005_labour_bulk_daily_wage_conversion.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202608240003_work_order_change_idempotency.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202608270001_labour_attendance_submission_state_fix.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202608270003_labour_attendance_snapshot_integrity.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202608270004_labour_attendance_snapshot_repair.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202608270005_labour_attendance_snapshot_repair_metadata.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202608290002_labour_attendance_finalization_snapshot_guard.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202608310001_procurement_purchase_order_templates.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference; UUID extension prerequisite; RLS/grant review |
| `202608310003_procurement_po_template_freeze.sql` | historical-backfill-omit-on-empty | existing business rows; omit for blank TEST | existing-row write/repair marker |
| `202608310004_procurement_requisition_global_approval_override.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202608310005_procurement_requisition_billing_global_approval_override.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202609020006_procurement_company_letterhead_master.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference; UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202609020008_procurement_company_gst_and_site_contacts.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202609020010_labour_attendance_submitted_date_lock_guard.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202609040021_labour_attendance_submission_date_status_merge_fix.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202609050001_labour_attendance_historical_date_status_repair.sql` | historical-backfill-omit-on-empty | existing business rows; omit for blank TEST | existing-row write/repair marker |
| `202609050002_labour_attendance_period_scoped_identity.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202609050003_employee_signature_profiles.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference; UUID extension prerequisite; RLS/grant review |
| `202609060001_procurement_purchase_orders_non_rfq_baseline.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference; UUID extension prerequisite |
| `202609060002_procurement_purchase_orders_non_rfq_create_rpcs.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review |
| `202609060003_procurement_purchase_orders_non_rfq_master_resolver.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference; function/trigger security review |
| `202609060004_procurement_purchase_orders_non_rfq_update_rpcs.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review |
| `202609060005_procurement_purchase_orders_non_rfq_workflow_documents.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference; function/trigger security review |
| `202609060006_procurement_purchase_orders_non_rfq_security.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | RLS/grant review |
| `202609070001_store_grn_schema_baseline.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference; UUID extension prerequisite |
| `202609070002_store_grn_workflow_baseline.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review |
| `202609070003_store_inventory_material_issue_baseline.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; function/trigger security review |
| `202609070004_store_security_baseline.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference; RLS/grant review |
| `202609070005_store_goods_receipts_permission_compatibility.sql` | idempotent-reference-permission-seed-review | parent schema plus synthetic-only/idempotence review | reference or permission write |
| `202609070006_settings_po_master_permissions.sql` | idempotent-reference-permission-seed-review | parent schema plus synthetic-only/idempotence review | reference or permission write |
| `202609070007_tenant_branding.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference; UUID extension prerequisite; RLS/grant review |
| `202609080001_procurement_item_master_atomic_delete.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202609080002_fix_procurement_po_company_neutral_site_resolver.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference; function/trigger security review |
| `202609090001_procurement_po_delivery_location_contract.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference; function/trigger security review |
| `202609090003_vendor_address_soft_enforcement.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202609090004_siteqube_platform_phase1_compatibility_repair.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202609090005_siteqube_platform_phase1_bootstrap_compatibility.sql` | blank-schema-with-managed-auth-prereq | managed auth.users plus profile/role ordering | Auth reference; UUID extension prerequisite; RLS/grant review |
| `202609100007_procurement_combined_gst_billing_atomic.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202609100009_procurement_combined_gst_default_sync.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202609100010_procurement_po_valid_master_resolution.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference; function/trigger security review |
| `202609100011_procurement_master_graph_delete.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202609100012_procurement_po_delivery_no_default_selection.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference; function/trigger security review |
| `202609100014_procurement_po_edit_item_persistence.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202609120002_procurement_po_revision_stage_a_foundation.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202609120003_procurement_po_revision_stage_b_create.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference; UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202609120004_procurement_po_revision_stage_c1_workflow.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference; function/trigger security review; RLS/grant review |
| `202609120005_procurement_po_revision_stage_c2_receipt_guards.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202609120006_procurement_po_revision_stage_b_insert_fix.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference; UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202609250005_labour_worker_inactivation_atomic.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202609300001_work_order_item_master_and_lines.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202609300003_work_order_item_master_atomic_delete.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202610030001_work_order_pilot_drive_sync.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202610050001_work_order_platform_owner_delete.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202610070002_work_order_platform_owner_delete_canonical_documents.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202610080001_work_order_pilot_revisions.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference; UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202610080002_work_order_pilot_revision_approval_transition.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202610090001_work_order_pilot_ra_bills.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202610100001_work_order_pilot_ra_bill_persistence_compatibility.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202610100002_work_order_pilot_ra_bill_attachments.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference; UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202610100003_work_order_pilot_ra_bill_review_cycles.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202610120001_work_order_pilot_ra_bill_rejection.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202610120002_work_order_pilot_ra_bill_drive_filing.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; RLS/grant review |
| `202610120003_work_order_pilot_daily_wage_manual_items.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202610130001_work_order_pilot_ra_bill_soft_delete.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202610130002_work_order_pilot_ra_bill_hard_delete.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference; function/trigger security review; RLS/grant review |
| `202610130003_work_order_pilot_ra_bill_database_delete_pending.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202610130004_work_order_pilot_ra_bill_rejected_number_reuse.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202610140001_create_credit_notes.sql` | blank-schema-with-managed-storage-prereq | managed storage schema plus bucket/object-policy review | Storage reference; UUID extension prerequisite; RLS/grant review |
| `202610140002_work_order_pilot_ra_bill_adjustments.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202610140003_work_order_pilot_ra_bill_review_binding.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202610150001_procurement_po_contractor_recovery_debit_note.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review |
| `202610150003_work_order_pilot_ra_bill_over_quantity.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | UUID extension prerequisite; function/trigger security review; RLS/grant review |
| `202610150004_work_order_pilot_ra_bill_drive_filing_status.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202610160002_work_order_pilot_ra_bill_work_order_number_scope.sql` | historical-backfill-omit-on-empty | existing business rows; omit for blank TEST | existing-row write/repair marker |
| `202610160005_user_notifications_work_order_submission.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202610170004_procurement_po_recovery_vendor.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review |
| `202610260001_reports_browser_access_lockdown.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | RLS/grant review |
| `202610290001_work_order_daily_wage_contract.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202610310003_system_activity_query_indexes.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations |  |
| `202611020001_labour_reactivation_new_deployment.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review; RLS/grant review |
| `202611180001_labour_transfer_attendance_guard.sql` | blank-schema-after-foundation | historical core tables plus prior lexical migrations | function/trigger security review |
| `202611250001_labour_bulk_hard_delete_organization_scope.sql` | tenant-delta-after-191 | all parent schema/security objects plus source-contract review | untracked clone delta |
| `202611250002_labour_transfer_organization_predicates.sql` | tenant-delta-after-191 | all parent schema/security objects plus source-contract review | untracked clone delta |
| `202611250003_labour_rpc_organization_wrappers.sql` | tenant-delta-after-191 | all parent schema/security objects plus source-contract review | untracked clone delta |
| `202611260001_organization_storage_configurations.sql` | tenant-delta-after-191 | all parent schema/security objects plus source-contract review | untracked clone delta |

## Confirmed extension and security evidence

The confirmed PostgreSQL 17.12 result removes the former first-migration blocker for `gen_random_uuid()`. The migration source contains explicit `create extension if not exists pgcrypto` statements in `202607240001_create_labour_operations_v1.sql`, `202607240002_create_labour_attendance_import.sql`, `202607250001_create_labour_management_v2.sql`, `202608080010_procurement_phase1_foundation.sql`, and `202608130001_labour_attendance_date_documents.sql`. No other distinct extension function/type dependency was found in the migration source after excluding `gen_random_uuid()` and `pgcrypto`. The repeated per-file `UUID extension prerequisite` markers below refer to the now-confirmed `gen_random_uuid()` availability, not to an unresolved prerequisite; the five explicit `pgcrypto` declarations remain a separate source-level ordering review.

The next concrete blocker is the security state, not UUID generation: 48 migration files enable RLS, but the clone migration directory contains no `create policy` statement; the historical core contains no policies either. The source does contain 117 grant/revoke-bearing migration files, so least-privilege access cannot be inferred from RLS enablement alone. Storage setup inserts buckets into managed `storage.buckets`, but the migration source does not establish a complete `storage.objects` policy set. Function/trigger ordering and `SECURITY DEFINER` grants also require object-level reconciliation before an executable package can be produced.

## Why no executable package is emitted

The historical core has no functions, triggers, or policies; later migrations introduce security-sensitive functions/triggers, managed Auth/Storage references, and tenant-specific deltas. The source still does not prove the final policy, grant, Storage-object-policy, function/trigger ordering, or rollback state for a blank database. This plan therefore stops before SQL creation and application.
