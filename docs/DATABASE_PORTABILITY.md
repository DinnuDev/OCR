# Database Portability

## What Changed

The database has been updated to use **standard SQLite** instead of SQLCipher file-level encryption. This makes the database **portable across machines**.

### Before (SQLCipher)
- ❌ Database file encrypted with machine-specific key
- ❌ Copying database to another machine = broken database
- ❌ Required matching `STORAGE_ENCRYPTION_KEY` on all machines

### After (Portable SQLite)
- ✅ Database file is NOT encrypted (standard SQLite)
- ✅ Can copy database between machines freely
- ✅ Sensitive data still encrypted within database columns
- ✅ Storage key only needed to decrypt sensitive columns

## How It Works

### Database File
- The `.db` file itself is **not encrypted**
- Any SQLite browser can open and view the database structure
- You can copy it to any machine and it will work immediately

### Column-Level Encryption
Sensitive data is encrypted using AES-256-GCM:
- `file_data` - Uploaded document files
- `ocr_text` - OCR results
- `totp_secret` - MFA secrets
- Password hashes (bcrypt - not AES encrypted)

### Storage Key
- Located at `server/data/.storage_key`
- Auto-generated on first run if missing
- Only needed to decrypt encrypted column data
- **Not required** to open/read the database structure

## Usage Scenarios

### Clone Repository to New Machine
1. Clone the repo
2. Copy `server/data/ocr_engine.db` from old machine
3. Start the server - it will auto-generate a new storage key
4. ✅ Database structure and schemas work immediately
5. ⚠️  Encrypted column data (file contents, OCR text) will not be readable without the original storage key

### Share Database with Team
1. Copy `server/data/ocr_engine.db` to shared location
2. Team members can use it immediately
3. Each machine has its own storage key
4. Only schemas, rules, workflows, and user accounts are shared
5. File contents remain encrypted per-machine

### Full Data Migration
If you need ALL data (including encrypted columns):
1. Copy `server/data/ocr_engine.db`
2. Copy `server/data/.storage_key` (⚠️  secure this file!)
3. Both files on the new machine = full data access

## Security

### What's Protected
- ✅ Uploaded document contents (encrypted in column)
- ✅ OCR extracted text (encrypted in column)
- ✅ TOTP MFA secrets (encrypted in column)
- ✅ User passwords (bcrypt hashed)

### What's Visible
Anyone with the `.db` file can see:
- Database structure and table schemas
- Document metadata (filename, size, upload date)
- User accounts (username, email, roles)
- Schema definitions and rules
- Workflow configurations

### Recommendations

**Development:**
- Current setup is perfect ✅
- Easy to share database structure
- No encryption key hassles

**Production:**
- Consider encrypting the entire data directory at OS level
- Use disk encryption (BitLocker, LUKS, etc.)
- Restrict file permissions on `.storage_key`
- Back up `.storage_key` securely

## Migration

Your database has already been migrated to the portable format.

### Backup
Original encrypted database backed up to:
```
server/data/ocr_engine.db.backup
```

### Rollback (if needed)
```bash
cd server/data
rm ocr_engine.db ocr_engine.db-wal ocr_engine.db-shm
mv ocr_engine.db.backup ocr_engine.db
```

Then revert the code changes in `server/app/database.py`.

## Technical Details

### Database Connection
- Uses standard `sqlite3` module (built into Python)
- No SQLCipher dependency
- WAL mode enabled for concurrent access
- Foreign keys enabled

### Encrypted Columns
Still use `app/crypto.py` helpers:
- `encrypt_bytes()` / `decrypt_bytes()` for BLOB columns
- `encrypt_text()` / `decrypt_text()` for TEXT columns
- AES-256-GCM with storage key
- Base64 encoded for storage

### Storage Key
```python
from app.crypto import get_storage_key

# Auto-loads or generates key
key = get_storage_key()  # Returns bytes
```

## FAQ

**Q: Can I open the database in SQLite Browser?**
A: Yes! The database is standard SQLite. Use DB Browser for SQLite or any SQLite tool.

**Q: Will I see encrypted data in SQLite Browser?**
A: Yes, but it will show as base64-encoded gibberish. Use the app to view decrypted data.

**Q: Can I copy database to Windows/Mac/Linux?**
A: Yes! SQLite is cross-platform. The database works on all operating systems.

**Q: What if I lose the storage key?**
A: You'll lose access to encrypted column data (file contents, OCR text). User accounts, schemas, and rules remain accessible.

**Q: Is this less secure?**
A: For production, combine with OS-level disk encryption. For development, this is more convenient and equally secure.

**Q: Can I re-enable SQLCipher?**
A: Yes, but you'll need to modify `server/app/database.py` and install `sqlcipher3-wheels`. Not recommended - use disk encryption instead.
