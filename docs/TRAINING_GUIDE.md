# Model Training Guide

_How to improve extraction accuracy by labeling your own insurance documents._

---

## Overview

The OCR engine ships with `en_core_web_trf` (a general-purpose spaCy NER model). It works out of the box but achieves only **40–60% accuracy** on insurance-specific documents (ACORD forms, loss runs, policy declarations) because it was trained on general text.

The built-in **Training Studio** lets you:
- Teach the model which fields to extract from each document type
- Add document-type keywords so the classifier auto-identifies incoming files
- Add regex patterns for highly structured fields (policy numbers, NAIC codes, dates)
- Fine-tune the NER model on your own labeled documents — no ML expertise required

Trained models are saved to `server/models/` and loaded automatically on the next extraction.

---

## Quick Start

1. Log in as an **admin** or **user** with access to the Training page
2. Navigate to **Training Studio** (sidebar → Training)
3. Follow the three-step wizard: **Create session → Label documents → Train**

---

## Step 1 — Create a Training Session

Click **New Session** and give it a descriptive name (e.g. `ACORD 25 — June 2026`).

A session groups related documents together. You can have multiple sessions for different document types or improvement iterations. Sessions persist and can be resumed.

---

## Step 2 — Upload Documents

Click **Add Documents** inside the session. You can upload:

| Format | Notes |
|--------|-------|
| PDF | Multi-page supported |
| PNG / JPG / TIFF | Single or multi-page |
| DOCX / XLSX | Converted to text automatically |

The backend OCR's each file immediately and stores the extracted text for labeling. The original file is not required after this point.

**Recommended quantity:**

| Goal | Documents needed |
|------|-----------------|
| Document type detection only | 3–5 per type |
| Unlock NER training | 10+ total examples |
| Reliable field extraction | 50–100 per document type |
| Production-grade accuracy (80%+) | 500–1,000 per document type |

---

## Step 3 — Label Each Document

Select a document from the left panel. The labeling form has four sections:

### Document Type _(required)_
Enter a short machine-readable identifier for the document category.

```
acord_25
acord_126
loss_run
policy_declaration
endorsement
invoice
```

This trains the classifier to auto-detect the document type on future uploads. Use consistent names across sessions.

### Field Values
Enter the **correct** value for each extracted field. These become NER ground-truth spans — the model learns what text in what position corresponds to which field.

Common insurance fields to label:

| Field name | Example value |
|------------|--------------|
| `policy_number` | `POL-2025-001234` |
| `insured_name` | `Acme Corporation` |
| `effective_date` | `2025-06-01` |
| `expiration_date` | `2026-06-01` |
| `coverage_amount` | `$1,000,000` |
| `deductible` | `$5,000` |
| `carrier_name` | `Hartford Fire Insurance` |
| `naic_code` | `19682` |
| `ein_fein` | `12-3456789` |

Leave fields blank if they are not present in the document.

### Keywords
Add words or phrases that are distinctive to this document type. These feed the document classifier.

Examples for `acord_25`:
- `certificate of liability insurance`
- `acord 25`
- `certificate holder`
- `this certificate is issued as a matter of information`

### Regex Patterns _(optional)_
Add custom regex patterns for fields that follow a strict format. These take priority over NER for those fields.

| Field | Pattern example |
|-------|----------------|
| `policy_number` | `[A-Z]{2,4}-\d{4}-\d{6}` |
| `naic_code` | `\b\d{5}\b` |
| `ein_fein` | `\d{2}-\d{7}` |

Once all fields are filled in, click **Save Labels**. The document is marked as labeled and the panel advances to the next unlabeled document automatically.

---

## Step 4 — Train

When you have labeled enough documents, click **Train with N labeled →** at the bottom of the document list.

### Training Presets

| Preset | Time | Epochs | Best for |
|--------|------|--------|----------|
| **Fast** | ~1 min | 10 | Quick smoke-test after labeling a few documents |
| **Balanced** _(default)_ | ~3 min | 20 | Regular iterative improvement |
| **Thorough** | ~10 min | 50 | Final training run before production use |

### What happens during training

The backend runs three steps in sequence:

1. **Classifier update** — keyword hints for each document type are written to the document classifier
2. **Regex update** — custom patterns are saved to `server/app/postprocessing/custom_patterns.json`
3. **NER model fine-tuning** — if ≥10 labeled NER examples exist, `ModelTrainer` fine-tunes the spaCy model and saves it to `server/models/training_session_<id>/`

A progress bar polls the server until the run completes. When finished, the UI shows:
- Number of documents trained on
- Number of NER training examples generated
- NER metrics (precision / recall / F1) if model training ran

---

## Step 5 — Verify

After training, process one of your test documents through the normal upload flow:

1. Go to **Upload** and upload a document of the type you just trained on
2. Wait for OCR to complete (status → `completed`)
3. Click **Extract** and choose the matching schema
4. Check the extracted fields — confidence scores should be higher and field values more accurate

If accuracy is still low, add more labeled examples and re-train. Each iteration typically improves results.

---

## Tips for Better Results

**Consistency is more important than quantity.**  
Use the same `document_type` string across all sessions for the same document category. Mixed naming (`acord25` vs `acord_25` vs `ACORD 25`) splits the classifier's signal.

**Label the hard cases.**  
Documents where the current model struggles (low confidence scores) are the most valuable training examples. Export them from the accuracy dashboard and add them to a session.

**Use regex for structured fields.**  
Policy numbers, NAIC codes, EINs, and ISO form numbers follow rigid formats. A regex pattern always beats NER for these — add them in the Regex Patterns section.

**One session per document type.**  
Keeping sessions focused on a single document type makes it easier to track accuracy improvements and re-train selectively.

**Re-train after collecting 50+ new labels.**  
Small batches (3–5 documents) only update the classifier and regex. The NER model benefits most from larger batches.

---

## Where Models Are Stored

| Artifact | Location |
|----------|----------|
| Trained NER models | `server/models/training_session_<id>/` |
| Custom regex patterns | `server/app/postprocessing/custom_patterns.json` |
| Classifier keyword hints | Embedded in accuracy DB |
| Labeled training data | Accuracy SQLite DB (`training_documents`, `training_data` tables) |

The NER model is loaded automatically by `ml_extractor.py` at startup. It checks `server/models/` before falling back to `en_core_web_sm`.

---

## API Endpoints (for automation)

If you want to drive training programmatically (e.g. from a CI script):

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/training/sessions` | Create a new session |
| `POST` | `/training/sessions/{id}/documents` | Upload a document (multipart) |
| `GET` | `/training/sessions/{id}/documents` | List documents in a session |
| `POST` | `/training/sessions/{id}/documents/{tdoc_id}/labels` | Submit labels for a document |
| `POST` | `/training/sessions/{id}/run` | Start a training run |
| `GET` | `/training/sessions/{id}/status` | Poll training progress |
| `GET` | `/training/sessions` | List all sessions |
