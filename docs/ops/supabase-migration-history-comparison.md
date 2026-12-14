# Offline Supabase migration-history comparison

`scripts/compare-supabase-migration-history.mjs` compares local migration filenames and raw file-byte SHA-256 hashes with an explicitly supplied offline JSON inventory. It does not connect to Supabase, read environment variables, invoke the Supabase CLI, print SQL, or apply, repair, rename, or remap a migration.

The inventory is a non-empty JSON array. Each record may contain only:

```json
{"version":"20400101000001","name":"synthetic_name","checksum":"<64-character SHA-256 hex>"}
```

`checksum` is optional. Use only a reviewed offline export with version, name, and optional checksum fields. The checked-in fixture is synthetic and is not a project inventory.

Run from the repository root:

```sh
node scripts/compare-supabase-migration-history.mjs --inventory /path/to/offline-inventory.json
```

The local directory defaults to `supabase/migrations`. Supply `--migrations-dir` to compare a different local fixture directory, or `--json` for deterministic machine-readable output. Exit code `0` means every record has an exact version and checksum match with no name mismatch; `1` means the comparison completed but discrepancies or ambiguity need review; `2` means the arguments, inventory, or local input could not be read or validated.

## Result meanings

| Result | Meaning |
| --- | --- |
| `same_version_same_hash` | The version and raw-byte SHA-256 match. A differing name is shown separately and still requires review. |
| `same_version_checksum_unavailable` | The version exists locally, but the inventory has no checksum; byte equality is unverified. |
| `checksum_conflict` | The same version has different SHA-256 values. Bytes are compared exactly; a trailing newline is significant. |
| `name_only_candidate_not_equivalent` | A local file has the same name at a different version. Names do not establish migration identity. |
| `remote_entry_without_local_file` | An inventory version has no local version or same-name candidate. |
| `local_entry_not_in_inventory` | A local version is absent from the offline inventory. |
| `ambiguous_duplicate_version` | A version appears more than once on either side; no record is paired automatically. |
| `ambiguous_name_only_candidates` | Name-based candidates are repeated or ambiguous; no equivalence is inferred. |
| `invalid_local_filename` | A local `.sql` entry does not use the expected `<14-digit-version>_<name>.sql` filename or is not a regular file. |

This report is diagnostic only. A finding is not an instruction to change migration history. Follow ADR 0011: applied migrations are immutable. Resolve provenance and review through the established project process before any separate repair decision. This command performs no repair.
