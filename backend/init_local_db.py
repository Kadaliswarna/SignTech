"""Initialize local PGlite/PostgreSQL database with schema, migrations, and demo data."""
import os
import re
from pathlib import Path
import bcrypt
import psycopg
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent
load_dotenv(ROOT / ".env")
DB_URL = os.environ["DATABASE_URL"]


def make_bcrypt_literal(pw: str) -> str:
    h = bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()
    return f"'{h}'"


def clean_sql(sql: str) -> str:
    # Remove pgcrypto extension line (gen_random_uuid() is native in PG 13+)
    sql = re.sub(r"create\s+extension\s+if\s+not\s+exists\s+pgcrypto\s*;", "", sql, flags=re.I)
    # Remove Supabase storage.buckets insert if running outside Supabase Cloud
    sql = re.sub(
        r"insert\s+into\s+storage\.buckets\b.*?;",
        "",
        sql,
        flags=re.I | re.S,
    )
    # Replace crypt('...', gen_salt('bf')) with real Python bcrypt hashes
    sql = re.sub(
        r"crypt\(\s*'([^']+)'\s*,\s*gen_salt\(\s*'bf'\s*\)\s*\)",
        lambda m: make_bcrypt_literal(m.group(1)),
        sql,
    )
    return sql


def main() -> None:
    with psycopg.connect(DB_URL, autocommit=True) as conn:
        conn.execute(
            "create table if not exists _schema_migrations (filename text primary key, applied_at timestamptz default now())"
        )
        applied = {r[0] for r in conn.execute("select filename from _schema_migrations").fetchall()}

        exists = conn.execute(
            "select 1 from information_schema.tables where table_schema='public' and table_name='users'"
        ).fetchone()
        if not exists:
            conn.execute(clean_sql((ROOT / "schema.sql").read_text(encoding="utf-8")))
            print("Applied schema.sql")

        # Seed a local admin account before migrations that reference it (e.g. 012 announcements)
        admin_hash = bcrypt.hashpw(b"DemoAdmin123!", bcrypt.gensalt()).decode()
        conn.execute(
            """insert into users (id, full_name, email, password_hash, role, location, is_demo)
               values ('00000000-0000-4000-8000-000000000096'::uuid, 'Demo Admin', 'admin@signteach.example', %s, 'institution'::user_role, 'Bengaluru, Karnataka', true)
               on conflict (email) do nothing""",
            (admin_hash,),
        )

        migrations = sorted((ROOT / "migrations").glob("*.sql"))
        has_institution_profiles = bool(
            conn.execute(
                "select 1 from information_schema.tables where table_schema='public' and table_name='institution_profiles'"
            ).fetchone()
        )
        legacy_skip = {
            "002_storage.sql",
            "003_reset_notify.sql",
            "004_marketplace.sql",
            "005_demo_educators.sql",
            "006_demo_jobs.sql",
            "011_job_filters_statuses.sql",
        }
        for mig in migrations:
            if mig.name in applied:
                continue
            if not has_institution_profiles and mig.name in legacy_skip:
                conn.execute("insert into _schema_migrations (filename) values (%s) on conflict do nothing", (mig.name,))
                continue
            sql_text = clean_sql(mig.read_text(encoding="utf-8"))
            if not has_institution_profiles and mig.name == "007_auth_profiles.sql":
                sql_text = re.sub(r"alter\s+table\s+institution_profiles\b.*?;", "", sql_text, flags=re.I | re.S)
                sql_text = re.sub(r"insert\s+into\s+institution_profiles\b.*?;", "", sql_text, flags=re.I | re.S)
            conn.execute(sql_text)
            conn.execute("insert into _schema_migrations (filename) values (%s) on conflict do nothing", (mig.name,))
            print(f"Applied {mig.name}")

        print("Database initialization complete.")


if __name__ == "__main__":
    main()
