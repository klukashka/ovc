# Schedule writes with a separate video host owner

The deployment adds a second trigger to the lesson table after migration 77. Its security definer owns the video state table. Resolving that table also requires USAGE on the public schema when the default public grant has been revoked. Grant only schema USAGE to the non-login owner when installing the guard. Keep CREATE, role membership and access to student data disabled.

On an isolated PostgreSQL 18 instance the guard rejected a lesson with SQLSTATE 42501 before the grant. With USAGE an insert succeeded while the host was off. The stopping window still raised 40001. Revoking USAGE restored the previous privilege state. The earlier browser test used the normal migrations alone and did not cover the deployment trigger.

Use a disposable cluster with no application data and a privileged fixture role. From the repository root pipe the output of `bash tools/verification/lesson-guard.sh` to `psql -X -v ON_ERROR_STOP=1` on that cluster. The fixture uses the migration and the deployment guard as of this review. It rolls back all fixture changes.
