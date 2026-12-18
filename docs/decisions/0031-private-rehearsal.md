# ADR-0031: Private deployment rehearsal on VK Cloud

- Status: accepted for preparation on 2026-12-18, wording pending owner review
- Decider: project owner
- Related: [ADR-0013](0013-pilot-deployment.md), [ADR-0017](0017-dependency-release-age.md), [T-19, T-36 and T-39](../threat-model.md)

## Context

The operator needs to exercise the release bundle on the rented Ubuntu machine before admitting any users. The development stack enables test controls. The [pilot prerequisites](../roadmap.md#before-the-pilot) remain outstanding.

## Decision

Use one dedicated VK Cloud host in Russia for an operator-only rehearsal with synthetic data. Keep HTTPS on IPv4 loopback behind a local SSH forward. SSH accepts keys only and rate limits connections while the operator address changes. Use the fake meeting provider and database mail sink without enabling test control. The sink requires a disposable test database. Never promote this database or its credentials to the pilot.

## Alternatives considered

A public site or a deployment for invited learners would cross the first-user boundary. A local Compose run alone cannot exercise the remote host and tunnel.

## Consequences

The operator controls the entire machine. Local accounts and Docker administrators are trusted. The cold snapshot is a local rollback aid with no protection against loss of the host. Real lessons, external mail, personal data and public ingress are out of scope. A pilot still needs its own hosting decision if the provider changes, restricted SSH sources, security and legal reviews and tested off-host recovery under ADR-0013.

## Where it is applied

The [rehearsal instructions](../../rehearsal/README.md) describe assembly, verification and rollback.

## Closed rehearsal boundary (2026-12-18, pending owner review)

Only the reviewed loopback profile under `rehearsal/` is eligible for synthetic tests. Pin the Compose configuration, database initializer and proxy configuration before startup. Configuration changes require a fresh isolation review. Keep the public deployment rule for `deploy/` unchanged.
