# Database Backup — AUTTSS

There is currently no backup mechanism for this project. This document describes the minimum
practical process for a pilot deployment — a manual/scriptable MySQL dump, not a managed backup
service. Nothing here requires new infrastructure.

---

## 1. Taking a dump

The database is configured in `.env`:

```
DATABASE_URL="mysql://root:@localhost:3306/attsdb"
```

i.e. database `attsdb`, host `localhost`, port `3306`, user `root`, empty password (this project's
current dev config — use the real pilot credentials on a real deployment, and never a blank
password outside local dev).

`mysqldump` is not on this machine's PATH. On this dev machine it's installed via **Laragon**, at:

```
D:\laragon\bin\mysql\mysql-8.4.3-winx64\bin\mysqldump.exe
D:\laragon\bin\mysql\mysql-8.4.3-winx64\bin\mysql.exe
```

(Confirmed by inspecting the running `mysqld.exe` process's executable path — don't assume XAMPP
or WAMP just because those are common on Windows; check what's actually running with
`Get-CimInstance Win32_Process -Filter "Name LIKE '%mysqld%'"` in PowerShell if this ever moves to
a different machine.) Either add that `bin` directory to PATH, or use the full path directly as
below.

**Manual dump command:**

```bash
mysqldump -h localhost -P 3306 -u root attsdb > attsdb_backup_YYYY-MM-DD.sql
```

**No `-p` flag.** This was tested and found broken: `-p` with no value makes `mysqldump` prompt
interactively for a password on stdin, and hangs forever waiting for input — including in any
scripted/unattended context, where nothing will ever answer that prompt. It doesn't matter that
this dev account's password happens to be empty; `-p` alone unconditionally triggers the prompt.
The command above (verified working, produces a real ~700KB dump for this project's current dev
data) omits `-p` entirely, matching the actual empty-password dev config in `.env`.

For a **real deployment with a real password** on the DB user, don't use `-p` interactively either
— it has the same unattended-hang problem the moment this gets put in a scheduled task. Use a
`--defaults-extra-file` with restricted permissions (a small file containing `[client]` /
`user=...` / `password=...`, `chmod 600` or the Windows-permissions equivalent) instead, e.g.
`mysqldump --defaults-extra-file=C:\path\to\creds.cnf -h localhost -P 3306 attsdb > backup.sql`.
Never put a real password directly on the command line (`-pMyPassword`) — it ends up in shell
history and the process list.

For a compressed dump (recommended once the DB has real pilot data):

```bash
mysqldump -h localhost -P 3306 -u root attsdb | gzip > attsdb_backup_YYYY-MM-DD.sql.gz
```

### Automating it (optional, still simple)

A daily dump is one line in a scheduled task — no new tooling needed:

- **Windows Task Scheduler**: a daily trigger running a `.bat` file containing the `mysqldump`
  command above (with a timestamped filename).
- **cron** (if the pilot server is Linux): a daily cron entry running the same command.

Either way, the job is just "run `mysqldump`, write a timestamped file" — nothing more elaborate
is needed at this scale.

---

## 2. Where backups should be stored

**Not on the same disk as the database.** A backup that lives next to the live database is not a
backup against disk failure, ransomware, or "someone `rm -rf`'d the wrong folder" — it protects
against exactly one thing (accidental `DROP TABLE`) and nothing else.

Minimum bar for a pilot:

- Copy (or write directly) to a **separate physical location** — an external drive, a network
  share, or a cloud storage bucket (even a personal Google Drive / OneDrive folder synced from a
  different machine is better than nothing for a first pilot).
- If using cloud storage, the dump file is a full plaintext export of the database, including
  password hashes — store it somewhere access-controlled, not a public share link.

---

## 3. Retention

For a single-university pilot, a simple rolling policy is enough — no need for tiered
daily/weekly/monthly retention yet:

- Keep the **last 14 daily backups**, delete anything older.
- Additionally keep **one backup per completed academic term** (right after a term's timetable is
  published and finalized) indefinitely, or for as long as that term's data needs to be
  retrievable — this protects the one artifact that's expensive to regenerate (a published,
  live-used timetable) independent of the rolling daily window.

14 days is enough to catch "we noticed a problem a week later" without accumulating unbounded
storage. Adjust upward once there's a real pilot and a real sense of how far back "someone needs
this restored" tends to reach.

---

## 4. An untested backup is not a backup

None of the above is worth anything until a **restore** has actually been tried — a dump command
that runs without error only proves `mysqldump` produced a file, not that the file is usable.

**This has now been done once, for real, against this project's actual dev database** (2026-08-21).
Procedure used — same `-p`-omitted form as above, for the same reason (`-p` hangs unattended):

```bash
# 1. Take a real dump of the current DB
mysqldump -h localhost -P 3306 -u root attsdb > test_restore.sql

# 2. Restore it into a throwaway database (never restore a test into the live DB)
mysql -h localhost -P 3306 -u root -e "CREATE DATABASE attsdb_restore_test;"
mysql -h localhost -P 3306 -u root attsdb_restore_test < test_restore.sql

# 3. Verify it actually worked — row counts AND content, not just "the command didn't error":
mysql -h localhost -P 3306 -u root attsdb -e "CHECKSUM TABLE users, faculty, courses, timetable_entries;"
mysql -h localhost -P 3306 -u root attsdb_restore_test -e "CHECKSUM TABLE users, faculty, courses, timetable_entries;"
# Compare the two outputs — checksums must match exactly per table.

# 4. Clean up
mysql -h localhost -P 3306 -u root -e "DROP DATABASE attsdb_restore_test;"
```

Result of the 2026-08-21 run: dump was 701,530 bytes / 1,126 lines, restored cleanly (exit 0) into
`attsdb_restore_test`, and `users`/`faculty`/`courses`/`timetable_entries` row counts (61 / 59 / 68
/ 552) and `CHECKSUM TABLE` values matched exactly between the original and restored database —
not just equal counts, but byte-identical table content. Throwaway database dropped afterward; the
real dev database was never written to.

The commands above were corrected from an earlier draft of this doc that used `mysql`/`mysqldump
-p` throughout — that version was tested here first and hung indefinitely on every single command
(dump, create, restore, drop), because `-p` with no value always prompts interactively regardless
of whether the account has a password, and nothing answers that prompt in an unattended run. If
this procedure is repeated on a deployment where the DB user has a real password, adapt using the
`--defaults-extra-file` approach from Section 1 rather than reintroducing bare `-p`.

If this restore test hasn't been repeated recently (schema changes, a new MySQL install, a new
machine), treat this record as **stale**, not as a permanent guarantee — the whole point of this
section is "prove it now," not "it worked once, forever."
