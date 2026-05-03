"""Check user details and test login."""
from app.database import init_db, db_get_all_users
from app.auth import verify_password

init_db()

users = db_get_all_users()
username = "vutukurudinesh@gmail.com"

if username in users:
    user = users[username]
    print(f"\nUser: {username}")
    print(f"Password hash exists: {bool(user.get('password_hash'))}")
    print(f"MFA enabled: {user.get('mfa_enabled')}")
    print(f"MFA confirmed: {user.get('mfa_confirmed')}")
    print(f"TOTP secret exists: {bool(user.get('totp_secret'))}")
    
    # Test password verification
    test_passwords = ["test123", "Admin@123", "admin123"]
    for pwd in test_passwords:
        result = verify_password(pwd, user.get('password_hash', ''))
        if result:
            print(f"\n✓ Password '{pwd}' is CORRECT")
            break
    else:
        print(f"\n✗ None of the test passwords match")
        print(f"\nTry resetting the password with:")
        print(f"  python reset_password.py")
else:
    print(f"User {username} not found")
    print(f"Available users: {list(users.keys())}")
