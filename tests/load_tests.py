"""
Load test suite using Locust for OCR Engine API.

This test simulates realistic user behavior and helps identify:
  - Performance bottlenecks
  - Breaking points under load
  - API stability at scale

Usage:
    locust -f tests/load_tests.py --host=http://localhost:8000
    # Then open http://localhost:8089 to configure and run tests

Or run headless:
    locust -f tests/load_tests.py --host=http://localhost:8000 \
        --users 50 --spawn-rate 5 --run-time 5m --headless
"""

import os
from io import BytesIO
from pathlib import Path

from locust import HttpUser, between, task
import jwt


class OCRUser(HttpUser):
    """Simulates a user interacting with the OCR API."""
    
    wait_time = between(1, 5)  # Wait 1-5 seconds between requests
    
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.auth_token = None
        self.document_id = None
    
    def on_start(self):
        """Called when a user starts - authenticate."""
        self.authenticate()
    
    def authenticate(self):
        """Get a JWT token for API access."""
        response = self.client.post(
            "/login",
            json={"username": "admin", "password": "Admin@123"},
            name="/login",
        )
        
        if response.status_code == 200:
            data = response.json()
            self.auth_token = data.get("access_token")
            print(f"[LOAD TEST] Authenticated: {self.auth_token[:20]}...")
        else:
            print(f"[LOAD TEST] Auth failed: {response.status_code}")
    
    def get_headers(self):
        """Get headers with authentication token."""
        return {"Authorization": f"Bearer {self.auth_token}"} if self.auth_token else {}
    
    @task(3)
    def upload_document(self):
        """Task: Upload a document (heavy operation)."""
        if not self.auth_token:
            return
        
        # Create a small test PDF in memory
        test_content = b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog >> endobj\nxref\ntrailer\n<< /Size 2 /Root 1 0 R >>\nstartxref\n0\n%%EOF"
        
        files = {"file": ("test.pdf", BytesIO(test_content), "application/pdf")}
        params = {"process_ocr": "true"}
        
        with self.client.post(
            "/upload",
            files=files,
            params=params,
            headers=self.get_headers(),
            name="/upload",
            catch_response=True,
        ) as response:
            if response.status_code == 200:
                data = response.json()
                self.document_id = data.get("id")
                response.success()
            else:
                response.failure(f"Upload failed: {response.status_code}")
    
    @task(5)
    def list_documents(self):
        """Task: List all documents (read operation)."""
        if not self.auth_token:
            return
        
        with self.client.get(
            "/documents",
            headers=self.get_headers(),
            name="/documents",
            catch_response=True,
        ) as response:
            if response.status_code == 200:
                response.success()
            else:
                response.failure(f"List failed: {response.status_code}")
    
    @task(4)
    def get_document_status(self):
        """Task: Check document processing status."""
        if not self.auth_token or not self.document_id:
            return
        
        with self.client.get(
            f"/document/{self.document_id}",
            headers=self.get_headers(),
            name="/document/{doc_id}",
            catch_response=True,
        ) as response:
            if response.status_code in [200, 404]:
                response.success()
            else:
                response.failure(f"Status check failed: {response.status_code}")
    
    @task(1)
    def delete_document(self):
        """Task: Delete a document (rare operation)."""
        if not self.auth_token or not self.document_id:
            return
        
        with self.client.delete(
            f"/document/{self.document_id}",
            headers=self.get_headers(),
            name="/document/{doc_id}",
            catch_response=True,
        ) as response:
            if response.status_code in [200, 404]:
                self.document_id = None  # Reset for next upload
                response.success()
            else:
                response.failure(f"Delete failed: {response.status_code}")


class AdminUser(HttpUser):
    """Simulates an admin user checking metrics and logs."""
    
    wait_time = between(10, 20)
    
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.auth_token = None
    
    def on_start(self):
        """Called when a user starts - authenticate as admin."""
        response = self.client.post(
            "/login",
            json={"username": "admin", "password": "Admin@123"},
            name="/login",
        )
        if response.status_code == 200:
            self.auth_token = response.json().get("access_token")
    
    def get_headers(self):
        """Get headers with authentication."""
        return {"Authorization": f"Bearer {self.auth_token}"} if self.auth_token else {}
    
    @task(2)
    def check_health(self):
        """Task: Check system health."""
        self.client.get("/health", name="/health")
    
    @task(1)
    def view_metrics(self):
        """Task: View Prometheus metrics."""
        self.client.get("/metrics", name="/metrics")


# Load test scenarios
class LightLoad(OCRUser):
    """Light load: 10-20 concurrent users."""
    wait_time = between(5, 10)


class NormalLoad(OCRUser):
    """Normal load: 50-100 concurrent users."""
    wait_time = between(2, 5)


class HeavyLoad(OCRUser):
    """Heavy load: 200+ concurrent users."""
    wait_time = between(0.5, 2)


class SpikeLoad(OCRUser):
    """Spike load: Sudden increase to 1000 users."""
    wait_time = between(0.1, 1)
