# Private rehearsal on VK Cloud

Scope: [ADR-0031](../docs/decisions/0031-private-rehearsal.md). Use a dedicated Linux amd64 Docker host, the owner alone, synthetic data and no external ingress except key-based SSH. Do not use a shared host, a public proxy or the development environment files. Do not enable the test HTTP surface to confirm an account. Real mail, conferences and downloads through externally signed storage URLs are out of scope. An unverified account receives 403 on most authenticated routes. This exercise checks service readiness, not a confirmed tutor session. The database mail sink requires the disposable database suffix. The synthetic operator is not a legal identity.

## Build and transfer

Start from an inspected clean checkout of the release revision with the repository toolchains. Use a new empty destination on the server and verify its SSH host key first. The commands assume the SSH alias `ovc-stand` identifies the dedicated host. The machine must have Docker Engine, Compose v2, Bash, curl, nsenter, flock and OpenSSL. The server never needs a GitHub credential.

```sh
bundle=$(mktemp -d)/release
rehearsal/build.sh "$bundle"
ssh ovc-stand 'mkdir -m 700 ovc-rehearsal'
scp -r "$bundle/." ovc-stand:ovc-rehearsal/
```

The release contains two Linux executables, static assets, deployment configuration and its source revision. Keep state outside version control. On the server run the following commands from the uploaded directory.

```sh
sudo ./stand.sh init
sudo ./stand.sh up
sudo ./stand.sh check
```

Initialization refuses existing state. It generates separate credentials, an encryption key and a 30-day self-signed certificate. The application login owns the public schema in the synthetic database. Keep the release at the original path because the Compose project name derives from it. Stop before retrying a partial start. The services share one network namespace. Only HTTPS is forwarded to host loopback. The private registry credentials, local development settings and source tree are not part of the bundle. Docker administrators can see service settings. Never paste container inspection output or resolved Compose settings into a ticket.

On the workstation copy only the public certificate over verified SSH. In a separate terminal leave the forward running.

```sh
ssh ovc-stand 'sudo cat ovc-rehearsal/state/tls/stand.crt' > stand.crt
ssh -NT -o ExitOnForwardFailure=yes -L 127.0.0.1:18443:127.0.0.1:18443 ovc-stand
```

```sh
curl --cacert stand.crt https://127.0.0.1:18443/api/v1/health/ready
```

Use an isolated browser profile with the verified certificate scoped to this rehearsal. Never disable certificate verification. Confirm the root document loads. The worker process check does not prove mail delivery. Stop with `sudo ./stand.sh stop` before replacing files. Keep the previous bundle for rollback.

## Cold rollback drill

Use a fresh stand with enough free space for two additional copies of state. Run `sudo ./stand.sh snapshot` to stop the stack and copy the database, object store, keys and certificate together. Preserve the complete directory on this dedicated host. Its contents are sensitive and unencrypted. This one-shot rehearsal does not provide an off-host backup.

Start with `sudo ./stand.sh up`, make a synthetic change and then run `sudo ./stand.sh restore`. Restore stops the stack and keeps the displaced state in `previous`. Run `sudo ./stand.sh up` with the same release that wrote the snapshot. Verify a pre-snapshot marker survived and the later change disappeared. Do not restore a different major PostgreSQL version or apply an old binary to a newer schema. A repeated snapshot or restore refuses to overwrite existing recovery directories. Retire the disposable host state before any pilot. Never reuse the test database, storage or keys for users.

See the [pilot requirements](../docs/roadmap.md#before-the-pilot) for the remaining security, legal and operational checks.

Run `bash rehearsal/check-profile.sh` before assembly. A change to the pinned Compose, proxy or database initializer must be reviewed for isolation before replacing the digests in `stand.sh`.
