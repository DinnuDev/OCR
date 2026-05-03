"""
Migrate from SQLCipher encrypted database to portable standard SQLite.

This script:
1. Backs up your current encrypted database
2. Creates a new portable database
3. Copies all data from the old database to the new one

The new database file is NOT encrypted, making it portable across machines.
Sensitive column data remains encrypted with the storage key.
"""
import os
import shutil
import sqlite3
from pathlib import Path

# Setup paths
DATA_DIR = Path(__file__).parent / "data"
OLD_DB = DATA_DIR / "ocr_engine.db"
BACKUP_DB = DATA_DIR / "ocr_engine.db.backup"
NEW_DB = DATA_DIR / "ocr_engine_new.db"

def migrate():
    """Migrate encrypted database to portable format."""
    
    if not OLD_DB.exists():
        print(f"[INFO] No existing database found at {OLD_DB}")
        print(f"[INFO] Nothing to migrate - new database will be created on first run.")
        return
    
    # Backup the old database
    print(f"\n[1/4] Backing up current database...")
    shutil.copy2(OLD_DB, BACKUP_DB)
    print(f"      ✓ Backup created: {BACKUP_DB}")
    
    try:
        # Try to open old database with SQLCipher
        print(f"\n[2/4] Attempting to read old database...")
        try:
            from sqlcipher3 import dbapi2 as sqlite_cipher
            import hashlib
            
            # Try to get storage key
            try:
                from app.crypto import get_storage_key
                storage_key = get_storage_key()
                db_key = hashlib.sha256(storage_key + b"sqlcipher-db-v1").digest().hex()
                
                old_conn = sqlite_cipher.connect(str(OLD_DB))
                old_conn.execute(f"PRAGMA key=\"x'{db_key}'\"")
                
                # Test if we can read
                cursor = old_conn.execute("SELECT name FROM sqlite_master WHERE type='table'")
                tables = [row[0] for row in cursor.fetchall()]
                print(f"      ✓ Successfully opened encrypted database")
                print(f"      Found tables: {', '.join(tables)}")
                
            except Exception as e:
                print(f"      ✗ Could not decrypt database: {e}")
                print(f"\n[INFO] Database appears to be encrypted with a different key.")
                print(f"[INFO] Deleting old database and starting fresh...")
                old_conn = None
                
        except ImportError:
            print(f"      SQLCipher not installed - checking if database is already standard SQLite...")
            # Try standard SQLite
            old_conn = sqlite3.connect(str(OLD_DB))
            cursor = old_conn.execute("SELECT name FROM sqlite_master WHERE type='table'")
            tables = [row[0] for row in cursor.fetchall()]
            print(f"      ✓ Database is already standard SQLite")
            print(f"      Found tables: {', '.join(tables)}")
        
        if old_conn:
            # Create new database with standard SQLite
            print(f"\n[3/4] Creating new portable database...")
            new_conn = sqlite3.connect(str(NEW_DB))
            
            # Get all table schemas
            cursor = old_conn.execute(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
            )
            table_schemas = [row[0] for row in cursor.fetchall() if row[0]]
            
            # Create tables
            for schema in table_schemas:
                new_conn.execute(schema)
            
            # Copy data from all tables
            cursor = old_conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
            )
            tables = [row[0] for row in cursor.fetchall()]
            
            for table in tables:
                print(f"      Copying {table}...")
                # Get column names
                cursor = old_conn.execute(f"PRAGMA table_info({table})")
                columns = [row[1] for row in cursor.fetchall()]
                col_str = ", ".join(columns)
                
                # Copy data
                cursor = old_conn.execute(f"SELECT {col_str} FROM {table}")
                rows = cursor.fetchall()
                
                if rows:
                    placeholders = ", ".join(["?" for _ in columns])
                    new_conn.executemany(
                        f"INSERT INTO {table} ({col_str}) VALUES ({placeholders})",
                        rows
                    )
                    print(f"      ✓ Copied {len(rows)} rows from {table}")
                else:
                    print(f"      (empty table)")
            
            new_conn.commit()
            new_conn.close()
            old_conn.close()
            
            print(f"\n[4/4] Finalizing migration...")
            # Replace old database with new one
            OLD_DB.unlink()
            NEW_DB.rename(OLD_DB)
            
            # Also remove WAL files
            for ext in ["-wal", "-shm"]:
                wal_file = Path(str(OLD_DB) + ext)
                if wal_file.exists():
                    wal_file.unlink()
            
            print(f"\n{'='*70}")
            print(f"MIGRATION SUCCESSFUL!")
            print(f"{'='*70}")
            print(f"✓ Database is now portable and can be copied to other machines")
            print(f"✓ Sensitive data remains encrypted within database columns")
            print(f"✓ Original database backed up to: {BACKUP_DB}")
            print(f"{'='*70}\n")
            
        else:
            # Just delete and start fresh
            print(f"\n[3/4] Removing old database...")
            OLD_DB.unlink()
            for ext in ["-wal", "-shm"]:
                wal_file = Path(str(OLD_DB) + ext)
                if wal_file.exists():
                    wal_file.unlink()
            
            print(f"\n{'='*70}")
            print(f"DATABASE RESET")
            print(f"{'='*70}")
            print(f"✓ Old database removed")
            print(f"✓ New portable database will be created on next server start")
            print(f"✓ Backup saved to: {BACKUP_DB}")
            print(f"{'='*70}\n")
            
    except Exception as e:
        print(f"\n[ERROR] Migration failed: {e}")
        print(f"[INFO] Restoring backup...")
        if BACKUP_DB.exists():
            shutil.copy2(BACKUP_DB, OLD_DB)
            print(f"[INFO] Backup restored successfully")
        raise

if __name__ == "__main__":
    migrate()
