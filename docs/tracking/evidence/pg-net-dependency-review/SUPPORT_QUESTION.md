# Draft for Supabase Support — NOT SENT

Project: cutcpkegxwhnafrvfbcd. Please do not perform changes from this question alone; we are requesting feasibility/permission guidance first.

We are preparing a dedicated, non-owner/NOBYPASSRLS handoff login that must not have networking privileges. Read-only inspection shows:

- pg_net 0.19.5, owned by supabase_admin, registered in public, not relocatable.
- PUBLIC USAGE on net, EXECUTE on 12 invoker routines, full rights on request/response tables and rights on the request sequence.
- 32 existing roles inherit this surface. We want to preserve their effective rights, owners, grant options and memberships while excluding two future handoff roles; existing jobs/webhooks must continue unchanged.
- Current project postgres is not superuser, cannot SET ROLE to supabase_admin, and has no grant options on the managed net schema/routines. We will not retrieve a managed-owner credential or attempt escalation.
- Enabled CREATE EXTENSION event trigger issue_pg_net_access calls extensions.grant_pg_net_access; its metadata indicates PUBLIC grants. We have not executed it or tested an extension upgrade.

Is a managed-owner, atomic transition supported that explicitly preserves current roles' existing PUBLIC-derived privileges, then removes PUBLIC rights on only the net schema, 12 exact routines, two tables and one sequence? How should it be applied without broadening our existing admin privileges, and what supported mechanism prevents later extension maintenance from silently restoring PUBLIC access?

Please confirm treatment of built-in/managed roles in that explicit preservation roster, invoker function table/sequence prerequisites for this installed version, lifecycle/update behavior, and the supported differential rollback. If such customization is unsupported, please recommend a supported isolation approach. No owner/password/key disclosure, extension disable/reinstall, schema move, job change or actual HTTP request is requested.

Our sending/enrichment and other outbound controls remain off. Any implementation/application needs a separately reviewed package and explicit owner approval.
