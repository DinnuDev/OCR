"""Reset password for a user."""
from app.database import init_db, db_update_user_rbac
from app.auth import hash_password

init_db()

username = "vutukurudinesh@gmail.com"
new_password = "Admin@123"

# Update password
db_update_user_rbac(username, password_hash=hash_password(new_password))

print(f"\n{'='*70}")
print(f"PASSWORD RESET SUCCESSFUL")
print(f"{'='*70}")
print(f"Username: {username}")
print(f"New Password: {new_password}")
print(f"\nYou can now log in with these credentials.")
print(f"{'='*70}\n")
