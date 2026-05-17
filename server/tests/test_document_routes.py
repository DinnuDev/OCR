import pytest

@pytest.mark.integration
class TestDocumentRoutes:
    def test_list_documents_requires_auth(self, client):
        response = client.get("/documents")
        assert response.status_code == 401

    def test_list_documents_with_auth(self, client, admin_user):
        client.post("/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        from app.auth import create_access_token
        token = create_access_token(admin_user["username"])
        
        response = client.get("/documents", headers={
            "Authorization": f"Bearer {token}"
        })
        
        assert response.status_code == 200
        data = response.json()
        # Response is either a list or a dict with a 'documents' key
        assert isinstance(data, (list, dict))

    def test_upload_document_requires_auth(self, client):
        response = client.post("/upload")
        assert response.status_code == 401

    def test_upload_valid_document(self, client, admin_user, temp_dir):
        client.post("/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        from app.auth import create_access_token
        token = create_access_token(admin_user["username"])
        
        from PIL import Image
        img = Image.new('RGB', (100, 100), color='white')
        img_path = temp_dir / "test.png"
        img.save(img_path)
        
        with open(img_path, 'rb') as f:
            response = client.post("/upload", headers={
                "Authorization": f"Bearer {token}"
            }, files={
                "file": ("test.png", f, "image/png")
            })
        
        assert response.status_code in [200, 201]

    def test_upload_unsupported_file_type(self, client, admin_user, temp_dir):
        client.post("/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        from app.auth import create_access_token
        token = create_access_token(admin_user["username"])
        
        file_path = temp_dir / "test.exe"
        file_path.write_bytes(b"fake exe")
        
        with open(file_path, 'rb') as f:
            response = client.post("/upload", headers={
                "Authorization": f"Bearer {token}"
            }, files={
                "file": ("test.exe", f, "application/exe")
            })
        
        assert response.status_code == 400

    def test_get_document_details(self, client, admin_user):
        client.post("/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        from app.auth import create_access_token
        token = create_access_token(admin_user["username"])
        
        response = client.get("/documents/test-id", headers={
            "Authorization": f"Bearer {token}"
        })
        
        assert response.status_code in [200, 404]

    def test_delete_document(self, client, admin_user):
        client.post("/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        from app.auth import create_access_token
        token = create_access_token(admin_user["username"])
        
        response = client.delete("/documents/test-id", headers={
            "Authorization": f"Bearer {token}"
        })
        
        assert response.status_code in [200, 404]

@pytest.mark.integration
class TestPostProcessing:
    def test_extract_without_schema(self, client, admin_user):
        client.post("/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        from app.auth import create_access_token
        token = create_access_token(admin_user["username"])
        
        response = client.post("/postprocess/test-id", headers={
            "Authorization": f"Bearer {token}"
        })
        
        assert response.status_code in [200, 404]

    def test_extract_with_schema(self, client, admin_user):
        client.post("/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        from app.auth import create_access_token
        token = create_access_token(admin_user["username"])
        
        response = client.post("/postprocess/test-id?schema=invoice", headers={
            "Authorization": f"Bearer {token}"
        })
        
        assert response.status_code in [200, 404]

    def test_list_schemas(self, client, admin_user):
        client.post("/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        from app.auth import create_access_token
        token = create_access_token(admin_user["username"])
        
        response = client.get("/schemas", headers={
            "Authorization": f"Bearer {token}"
        })
        
        assert response.status_code == 200
        assert isinstance(response.json(), dict)

@pytest.mark.integration
class TestAccuracyTracking:
    def test_submit_feedback(self, client, admin_user):
        client.post("/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        from app.auth import create_access_token
        token = create_access_token(admin_user["username"])
        
        feedback = {
            "document_id": "test-id",
            "document_type": "invoice",
            "corrections": [
                {
                    "field_name": "total",
                    "extracted_value": "100.00",
                    "corrected_value": "100.50"
                }
            ]
        }
        
        response = client.post("/accuracy/feedback", headers={
            "Authorization": f"Bearer {token}"
        }, json=feedback)
        
        assert response.status_code in [200, 404]

    def test_get_accuracy_stats(self, client, admin_user):
        client.post("/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        from app.auth import create_access_token
        token = create_access_token(admin_user["username"])
        
        response = client.get("/accuracy/dashboard", headers={
            "Authorization": f"Bearer {token}"
        })
        
        assert response.status_code == 200
