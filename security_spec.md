# Security Specification - Grampians Soaring Club

## Data Invariants
1. A user can only read and write their own flights and archives.
2. `userId` in the document must match the authenticated user's ID.
3. `takeoffTime`, `releaseTime`, and `landingTime` must be numbers or null.
4. Terminal state locking: Once a flight is 'landed' in both tug and glider records, certain fields should be immutable (except for admin correction, though we are doing per-user security here).
5. Timestamps: `updatedAt` and `createdAt` must use server time.

## The Dirty Dozen Payloads
1. **Identity Spoofing**: Attempt to create a flight with someone else's `userId`.
2. **Ghost Update**: Attempt to update a flight I don't own.
3. **Data Poisoning**: Attempt to inject a massive string into `payingPerson`.
4. **State Skip**: Attempt to set `tugStatus` to 'landed' without a `takeoffTime`.
5. **Orphaned Write**: Attempt to create an archive without any flights.
6. **Time Warp**: Attempt to set `updatedAt` to a past date instead of `request.time`.
7. **Role Escalation**: Attempt to delete an archive without the admin password (implemented in client currently, but rules should restrict delete).
8. **PII Leak**: Attempt to list all flights in the system without filtering by `userId`.

## Test Runner (Draft)
A test suite will be generated to verify:
- `get` / `list` only returns own data.
- `create` / `update` validates schema and ownership.
- `delete` restricted.
