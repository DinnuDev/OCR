# OCR Engine - Business User Guide

**Version:** 2.0  
**Last Updated:** May 14, 2026  
**Audience:** Business Users, Document Processors, Administrators

---

## Table of Contents

1. [Introduction](#introduction)
2. [Getting Started](#getting-started)
3. [Dashboard Overview](#dashboard-overview)
4. [Document Management](#document-management)
5. [Working with Schemas](#working-with-schemas)
6. [Creating Business Rules](#creating-business-rules)
7. [Building Workflows](#building-workflows)
8. [Underwriting](#underwriting)
9. [User Administration](#user-administration)
10. [Best Practices](#best-practices)
11. [FAQ](#faq)

---

## Introduction

### What is OCR Engine?

OCR Engine is an intelligent document processing platform that automatically extracts text and data from your documents. Whether you're processing invoices, receipts, forms, or any other business documents, OCR Engine helps you:

- **Digitize** paper documents and PDFs
- **Extract** key information automatically
- **Validate** data against business rules
- **Route** documents through approval workflows
- **Reduce** manual data entry time by up to 90%

### Key Benefits

✅ **Save Time** - Automate data entry and document processing  
✅ **Reduce Errors** - Eliminate manual typing mistakes  
✅ **Ensure Compliance** - Apply consistent business rules  
✅ **Track Everything** - Complete audit trail of all documents  
✅ **Scale Easily** - Process thousands of documents effortlessly  

### Who Should Use This Guide?

- Document processors and data entry staff
- Operations managers
- Compliance officers
- System administrators
- Business analysts

---

## Getting Started

### Accessing the System

1. **Open your web browser** (Chrome, Firefox, Edge, or Safari)
2. **Navigate to** the OCR Engine URL (provided by your IT department)
3. **You'll see the login screen**

### First-Time Login

#### Step 1: Enter Credentials
- Enter your **username** and **password**
- Click **Sign In**

**Alternatively — Single Sign-On (SSO):**
If your organization has configured OIDC (e.g., Okta, Azure AD, Google Workspace), click **Sign in with SSO** on the login page. You will be redirected to your identity provider and returned automatically after authentication.

#### Step 2: Set Up Multi-Factor Authentication (MFA)

For security, you'll need to set up two-factor authentication on your first login:

1. **Scan the QR code** with your authenticator app
   - Recommended apps: Google Authenticator, Microsoft Authenticator, Authy
   
2. **Enter the 6-digit code** from your authenticator app

3. **Click Confirm** to complete setup

#### Step 3: Future Logins

For all future logins:
1. Enter username and password
2. Enter the current 6-digit code from your authenticator app
3. Click Sign In

---

## Dashboard Overview

After logging in, you'll see the main dashboard with:

### Quick Stats

At the top of the dashboard:
- **Total Documents** - Number of documents you've processed
- **Pending** - Documents waiting for processing
- **Completed** - Successfully processed documents
- **Failed** - Documents that need attention

### Recent Activity

A list of your recently uploaded documents with:
- Document name
- Upload date and time
- Current status (Processing, Completed, Failed)
- Quick action buttons

### Quick Actions

- **Upload New Document** - Start processing a new document
- **View All Documents** - Browse your document library
- **Create Schema** - Define extraction templates
- **Manage Rules** - Set up business rules

---

## Document Management

### Uploading Documents

#### Method 1: Drag and Drop

1. Click the **Upload** tab in the left sidebar
2. **Drag files** from your computer directly onto the upload area
3. Files will begin uploading immediately
4. Track progress with the upload queue

#### Method 2: File Browser

1. Click the **Upload** tab
2. Click **Select Files** button
3. Browse and select files from your computer
4. Click **Open** to start upload

#### Supported File Types

✅ **Documents:** PDF, DOCX, DOC, XLSX, XLS, PPTX, PPT  
✅ **Images:** PNG, JPG, JPEG, TIFF, TIF, BMP, GIF, WEBP  
✅ **Text:** TXT, CSV, RTF  
✅ **Office:** ODT, ODS, ODP  

**Maximum file size:** 50 MB per file

### Monitoring Upload Progress

After uploading:

1. **Processing bar** shows OCR progress (0-100%)
2. **Status updates** as the document moves through stages:
   - **Uploading** (0-50%) - File is being uploaded
   - **Processing** (50-99%) - OCR is extracting text
   - **Completed** (100%) - Ready to view

3. **Notifications** alert you when processing is complete

### Viewing Documents

#### Opening the Document Viewer

1. Go to **Documents** tab
2. Find your document in the list
3. Click the document name or **View** button

#### Viewer Features

**Zoom Controls:**
- **Zoom In** (+) - Make document larger
- **Zoom Out** (-) - Make document smaller
- **Fit to Width** - Fit document to screen width
- **Fit to Page** - Fit entire page on screen

**Navigation:**
- **Thumbnails** - Click sidebar thumbnails to jump to pages
- **Page arrows** - Navigate forward/backward
- **Page number** - Type a specific page number

**Search:**
- **Search box** - Find text within the document
- **Highlights** - Matched text is highlighted yellow
- **Next/Previous** - Jump between search results

**Actions:**
- **Download** - Save the original file
- **Reprocess** - Re-run OCR with different settings
- **Delete** - Remove document permanently

### Working with OCR Text

#### Viewing Extracted Text

1. Open the document in the viewer
2. Click the **OCR Text** tab
3. View the complete extracted text
4. **Copy** text to clipboard as needed

#### Viewing Extracted Data

1. Click the **Extracted Data** tab
2. See structured fields extracted from the document:
   - Invoice Number
   - Amount
   - Date
   - Vendor Name
   - etc.

3. **Edit** incorrect values if needed
4. **Save** changes

#### Handling OCR Errors

If text wasn't extracted correctly:

1. Click **Reprocess OCR**
2. Try a different language if the document isn't in English
3. For poor quality scans:
   - Increase the DPI setting
   - Rescan the original at higher quality

### Searching Documents

#### Quick Search

1. Go to **Documents** tab
2. Use the **search box** at the top
3. Search by:
   - Document name
   - Document type (invoice, receipt, etc.)
   - Extracted text content

#### Advanced Filtering

Use filters to narrow results:
- **Status** - Show only completed, failed, or processing
- **Date Range** - Documents uploaded within a time period
- **Document Type** - Filter by invoice, receipt, form, etc.

### Deleting Documents

⚠️ **Warning:** Deleted documents cannot be recovered!

1. Go to **Documents** tab
2. Find the document to delete
3. Click the **Delete** icon (trash can)
4. Confirm deletion

**Bulk Delete:**
1. Check the boxes next to multiple documents
2. Click **Delete Selected**
3. Confirm deletion

### Document Version History

Every time a document is re-processed with OCR, the previous result is preserved as a version record.

1. Open the document in the viewer
2. Click the **Version History** tab
3. See all previous OCR runs:
   - Version number
   - Date and time
   - Who triggered it
4. Click any version to view its extracted text and data
5. Click **Restore** to revert to a previous extraction result

---

## Working with Schemas

### What are Schemas?

Schemas are templates that tell the OCR Engine what data to extract from specific document types. Think of them as forms that define which fields to look for.

**Example:** An Invoice Schema might extract:
- Invoice Number
- Vendor Name  
- Total Amount
- Invoice Date
- Line Items

### Creating a New Schema

1. Click **Schemas** in the sidebar
2. Click **New Schema** button
3. Enter a **Document Type** name (e.g., "Invoice", "Receipt", "Form")
4. Click **Add Field** for each piece of data you want to extract

#### Defining Fields

For each field:

**Field Name:** What you want to call this field (e.g., "Invoice Number")

**Field Type:** The kind of data:
- **Text** - Names, addresses, descriptions
- **Number** - Amounts, quantities, IDs
- **Date** - Invoice dates, due dates
- **Email** - Email addresses
- **Phone** - Phone numbers

**Aliases:** Alternative names this field might appear as
- Example: "Invoice No", "Inv #", "Invoice Number"

**Extraction Pattern (Optional):** Regular expression for specific formats
- Example for invoice: `INV[0-9]{6}` matches "INV123456"

**Required:** Check if this field must have a value

**Validation Rules (Optional):**
- Minimum/maximum values for numbers
- Date ranges
- Allowed values (dropdown options)

#### Example: Creating an Invoice Schema

```
Document Type: Invoice

Fields:
1. Invoice Number
   - Type: Text
   - Aliases: "Invoice No", "Inv #", "Invoice ID"
   - Pattern: INV[0-9]{6}
   - Required: Yes

2. Total Amount
   - Type: Number
   - Aliases: "Total", "Amount Due", "Grand Total"
   - Required: Yes
   - Minimum: 0

3. Invoice Date
   - Type: Date
   - Aliases: "Date", "Inv Date"
   - Required: Yes

4. Vendor Name
   - Type: Text
   - Aliases: "From", "Supplier", "Company"
   - Required: Yes
```

### Editing Schemas

1. Go to **Schemas** tab
2. Click on the schema name
3. Make your changes:
   - Add new fields
   - Edit existing fields
   - Remove fields
4. Click **Save**

### Testing Schemas

After creating a schema:

1. Upload a sample document
2. Select the schema type during processing
3. Review the extracted data
4. Adjust field aliases or patterns if needed
5. Re-test until extraction is accurate

### Best Practices for Schemas

✅ **Use descriptive field names** - Clear and consistent naming  
✅ **Add multiple aliases** - Documents use different terms  
✅ **Test with real documents** - Use actual samples from your workflow  
✅ **Start simple** - Add required fields first, expand later  
✅ **Document your schemas** - Add comments explaining special rules  

---

## Creating Business Rules

### What are Business Rules?

Business rules automatically take actions based on the data extracted from documents. They help you:

- **Flag** high-value invoices for approval
- **Route** documents to specific departments
- **Validate** that required fields are present
- **Alert** managers when conditions are met
- **Reject** documents that don't meet criteria

### Rule Components

Every rule has three parts:

1. **Conditions** - WHEN should this rule apply?
2. **Actions** - WHAT should happen?
3. **Priority** - Which rule runs first? (lower number = higher priority)

### Creating Your First Rule

#### Example: Flag High-Value Invoices

**Goal:** Automatically flag invoices over $5,000 for manager approval

1. Go to **Rules** tab
2. Click **New Rule**
3. Fill in the form:

**Basic Information:**
- **Rule Name:** "High Value Invoice Alert"
- **Document Type:** Invoice
- **Priority:** 10 (high priority)
- **Status:** Active

**Conditions:**
1. Click **Add Condition**
2. Select **Field:** Amount
3. Select **Operator:** Greater than or equal to (≥)
4. Enter **Value:** 5000

**Actions:**
1. Check **Flag Document** - Mark for review
2. Check **Send Notification** - Alert manager
3. Set **Route To:** "Manager Approval Queue"

4. Click **Save Rule**

### Condition Operators

- **Equals (=)** - Exact match
- **Not equals (≠)** - Doesn't match
- **Greater than (>)** - Larger than value
- **Less than (<)** - Smaller than value
- **Greater than or equal (≥)** - At least this value
- **Less than or equal (≤)** - At most this value
- **Contains** - Text includes this phrase
- **Starts with** - Text begins with this
- **Ends with** - Text ends with this
- **In list** - Value is one of these options

### Combining Multiple Conditions

#### AND Logic (All must be true)

**Example:** Flag invoices over $5,000 AND from vendor "ACME Corp"

1. Set **Condition Logic:** All conditions must match (AND)
2. Add conditions:
   - Amount ≥ 5000
   - Vendor Name = "ACME Corp"

#### OR Logic (Any can be true)

**Example:** Flag if amount > $10,000 OR status = "urgent"

1. Set **Condition Logic:** Any condition matches (OR)
2. Add conditions:
   - Amount > 10000
   - Status = "urgent"

#### Complex Logic (Nested Groups)

For more complex rules, nest condition groups:

```
All of these:
  ├─ Amount ≥ 5000
  └─ Any of these:
      ├─ Department = "Finance"
      └─ Category = "Capital Expense"
```

### Available Actions

**Flagging:**
- **Flag Document** - Mark for review
- **Set Priority** - High, Medium, Low

**Routing:**
- **Route To Queue** - Send to specific workflow queue
- **Assign To User** - Assign to specific person

**Notifications:**
- **Send Email** - Email notification
- **Send Alert** - In-app notification
- **Webhook** - Call external system

**Data Transformation:**
- **Set Field Value** - Change or add field
- **Calculate Field** - Compute derived values
- **Format Field** - Apply formatting

**Validation:**
- **Reject Document** - Stop processing, show error
- **Require Manual Review** - Force human check

### Testing Rules

Before activating a rule:

1. Click **Test Rule** button
2. Upload a sample document or enter test data
3. Review which rules matched
4. Check that the correct actions were applied
5. Adjust conditions if needed
6. Click **Save**

### Rule Priority

When multiple rules match:

- **Lower number = Higher priority** (Rule 1 runs before Rule 10)
- **Execution modes:**
  - **First Match** - Run the first matching rule, stop
  - **All Matching** - Run all matching rules in priority order
  - **Highest Priority Only** - Run only the highest priority match

### Rule Examples

#### Example 1: Missing Required Fields

```
Rule: "Incomplete Invoice"
Document Type: Invoice
Priority: 5

Conditions:
  - Invoice Number is empty
  OR
  - Amount is empty

Actions:
  - Flag as "Incomplete"
  - Send notification to data entry team
  - Do not route for approval
```

#### Example 2: Vendor Approval Required

```
Rule: "New Vendor Check"
Document Type: Invoice
Priority: 15

Conditions:
  - Vendor Name not in approved vendor list

Actions:
  - Flag as "New Vendor"
  - Route to "Vendor Approval Queue"
  - Notify procurement team
```

#### Example 3: Urgent Processing

```
Rule: "Rush Order"
Document Type: Purchase Order
Priority: 1

Conditions:
  - Priority field = "Urgent"
  OR
  - Due Date < Today + 2 days

Actions:
  - Set priority to HIGH
  - Route to "Express Processing"
  - Email operations manager
```

### Managing Rules

**Activating/Deactivating:**
- Toggle the **Active** switch to enable/disable a rule
- Disabled rules are saved but don't run

**Editing Rules:**
- Click the rule name to edit
- Make changes
- Click **Save**
- Previous rule version is backed up

**Deleting Rules:**
- Click the **Delete** button
- Confirm deletion
- Rule is removed permanently

---

## Building Workflows

### What are Workflows?

Workflows are visual processes that automatically route documents through multiple steps. They're like flowcharts that the system follows.

**Examples:**
- **Invoice Approval** - Review → Approval → Payment Queue
- **Loan Application** - Validation → Credit Check → Underwriting → Decision
- **Expense Report** - Classification → Policy Check → Manager Approval

### Workflow Components

**Nodes** - Steps in the workflow:
- **Rule Check** - Apply business rules
- **Manual Review** - Pause for human decision
- **Data Transform** - Modify or calculate fields
- **Conditional** - Branch based on conditions
- **Parallel** - Execute multiple paths simultaneously

**Edges** - Connections between steps:
- **Unconditional** - Always follow this path
- **Conditional** - Follow only if condition is true

### Creating a Workflow

#### Step 1: Start a New Workflow

1. Go to **Workflows** tab
2. Click **New Workflow**
3. Enter workflow details:
   - **Name:** "Invoice Approval Process"
   - **Document Type:** Invoice
   - **Description:** (optional) "Three-tier approval for invoices"

#### Step 2: Add Nodes

Drag nodes from the palette onto the canvas:

1. **Start Node** (automatically added)
2. Drag a **Rule Check** node
3. Drag a **Conditional** node
4. Drag a **Manual Review** node
5. Drag an **End Node**

#### Step 3: Configure Nodes

Click each node to configure:

**Rule Check Node:**
- Name: "Validate Invoice"
- Rules to apply: Select relevant rules
- Continue on: Success/Failure

**Conditional Node:**
- Name: "Check Amount"
- Condition: Amount ≥ 1000
- True path: Manager review
- False path: Auto-approve

**Manual Review Node:**
- Name: "Manager Approval"
- Assigned to: Manager role
- Required actions: Approve/Reject/Request Changes

#### Step 4: Connect Nodes

1. Click on a node's **output connector** (right side)
2. Drag to another node's **input connector** (left side)
3. Label the connection (optional): "Approved", "High Value", etc.

#### Step 5: Set Conditions on Edges

For conditional connections:
1. Click the edge (connector line)
2. Set the condition:
   - **Field:** Amount
   - **Operator:** ≥
   - **Value:** 1000
3. Click **Save**

#### Step 6: Test and Activate

1. Click **Test Workflow**
2. Upload a sample document
3. Watch it flow through the steps
4. Verify correct routing
5. Click **Activate** when ready

### Example Workflow: Invoice Approval

```
Start
  ↓
[Validate Invoice] ← Apply validation rules
  ↓
  ├─ Invalid? → [Reject] → End
  └─ Valid? → [Check Amount]
               ↓
               ├─ < $1,000 → [Auto-Approve] → End
               ├─ $1,000-$5,000 → [Manager Review]
               │                      ↓
               │                      ├─ Approved → [Payment Queue] → End
               │                      └─ Rejected → [Return to Sender] → End
               └─ > $5,000 → [Director Review]
                              ↓
                              ├─ Approved → [Payment Queue] → End
                              └─ Rejected → [Return to Sender] → End
```

### Node Types Explained

#### 1. Rule Check
- **Purpose:** Apply business rules to document
- **Use when:** You need to validate or classify data
- **Configuration:** Select which rules to run

#### 2. Manual Review
- **Purpose:** Pause for human decision
- **Use when:** Approval or quality check needed
- **Configuration:** 
  - Who reviews (role or person)
  - What actions are available
  - Time limits (optional)

#### 3. Data Transform
- **Purpose:** Modify or calculate fields
- **Use when:** Need to compute totals, format data, or set values
- **Configuration:** Define transformations (formulas, mappings)

#### 4. Conditional
- **Purpose:** Branch based on data
- **Use when:** Different paths for different scenarios
- **Configuration:** Set condition expression

#### 5. Parallel
- **Purpose:** Execute multiple steps simultaneously
- **Use when:** Independent processes can run concurrently
- **Configuration:** Define parallel branches

### Managing Workflow Executions

#### Viewing Active Executions

1. Go to **Workflows** tab
2. Click on a workflow name
3. Click **Executions** tab
4. See all running and completed executions

#### Resuming Paused Workflows

When a workflow reaches a Manual Review node:

1. You'll receive a notification
2. Go to **My Tasks** or **Pending Reviews**
3. Click the review item
4. View the document and data
5. Choose an action:
   - **Approve** - Continue to next step
   - **Reject** - Send to rejection path
   - **Request Changes** - Return for corrections
6. Add comments (optional)
7. Click **Submit**

#### Monitoring Workflow Performance

View workflow analytics:
- **Average completion time**
- **Success vs. failure rate**
- **Bottleneck identification** (which step takes longest)
- **Volume by status** (pending, completed, failed)

### Best Practices

✅ **Start simple** - Begin with 3-4 steps, expand later  
✅ **Test thoroughly** - Use real documents before going live  
✅ **Clear naming** - Use descriptive node names  
✅ **Add comments** - Document complex logic  
✅ **Set timeouts** - Prevent indefinite waiting  
✅ **Monitor regularly** - Check for stuck workflows  

---

## Underwriting

*Note: This section applies to insurance and financial services workflows. Contact your administrator to confirm the underwriting module is configured for your organisation.*

### What is the Underwriting Engine?

The built-in underwriting engine automatically evaluates submitted documents and produces a risk decision — **APPROVE**, **REFER**, or **DECLINE** — with reason codes and a premium indication.

### Submitting a Document for Underwriting Evaluation

1. Open a processed document in the viewer
2. Click the **Evaluate** button (Underwriting panel)
3. Review the pre-populated submission data extracted from the OCR result
4. Adjust any fields if needed
5. Click **Submit for Evaluation**

### Understanding the Decision

| Decision | Meaning |
|----------|--------|
| **APPROVE** | Risk is within appetite. Premium indication is provided. |
| **REFER** | Risk needs human underwriter review. Reason codes identify the concern. |
| **DECLINE** | Risk is outside appetite. Decline reason codes are logged. |

**Premium Indication:** The system returns an indicative premium range based on coverage limits and the calculated risk score. This is an estimate only — final pricing is set by underwriters.

### Risk Score Factors

The risk score (0–100) is calculated from six weighted factors:

| Factor | What it measures |
|--------|------------------|
| **Years in Business** | Operating history of the insured |
| **Annual Revenue / Payroll** | Size and exposure of the risk |
| **Prior Loss Ratio** | Claims history relative to premiums paid |
| **Coverage Limits Requested** | Size of the insurance ask |
| **Entity Type** | LLC, Corp, Sole Proprietor, etc. |
| **Territory / State** | Regulatory and geographic risk |

### Managing Appetite Rules

Administrators can configure which risks the organisation will accept:

1. Go to **Admin** → **Underwriting** → **Appetite Rules**
2. View existing rules (e.g., "Decline if loss ratio > 80%", "Refer if score < 40")
3. Click **New Rule** to add a rule:
   - **Rule Name:** e.g., "High-Hazard Territory Refer"
   - **Condition:** territory = "FL" AND coverage_amount > 5000000
   - **Action:** REFER with reason code `TERRITORY_RISK`
4. Set **Priority** (lower = checked first)
5. Click **Save**

### Reviewing REFER Decisions

When a submission receives a REFER decision:

1. Go to **Underwriting** → **Refer Queue**
2. See all submissions awaiting review
3. Click a submission to view:
   - Extracted fields
   - Risk score breakdown
   - Reason codes explaining the referral
4. Make your decision:
   - **Approve with conditions** — add special terms or endorsements
   - **Decline** — provide a decline reason
   - **Request more information** — return to submitter
5. Your decision is logged to the audit trail

---

## User Administration

*Note: This section is for administrators only*

### Managing Users

#### Creating New Users

1. Go to **Admin** → **Users**
2. Click **Add User**
3. Fill in user details:
   - Username
   - Email
   - First Name / Last Name
   - Initial password (user will change on first login)
4. Assign roles
5. Click **Create**

#### User Roles

**Admin:**
- Full system access
- Manage users and permissions
- Configure system settings
- View all documents

**User:**
- Upload and view own documents
- Use schemas and rules
- View assigned workflows
- No admin access

**Custom Roles:**
- Create custom roles with specific permissions
- Assign route-level permissions

#### Setting Permissions

For each user or role:
1. Go to **Admin** → **Users** → Select user
2. Click **Permissions** tab
3. Check allowed routes:
   - Dashboard
   - Upload
   - Documents
   - Schemas
   - Rules
   - Workflows
   - Admin Panel
4. Click **Save**

### Tenant Management

*Administrators of multi-tenant deployments only.*

Each tenant is a fully isolated data partition (separate documents, schemas, rules, workflows, users).

1. Go to **Admin** → **Tenants**
2. View all tenants
3. Click **New Tenant** to onboard a new organisation:
   - Tenant name
   - Plan (standard / enterprise)
4. Each user belongs to exactly one tenant; their JWT token carries the `tenant_id`

### System Settings

#### OCR Configuration

1. Go to **Admin** → **Settings**
2. **Default Language:** Set default OCR language (English, Spanish, etc.)
3. **DPI Setting:** Image resolution for PDF conversion (300 recommended)
4. **Supported Languages:** Enable/disable language packs

#### MFA Enforcement

1. Go to **Admin** → **Security**
2. Toggle **Require MFA for all users**
3. Set **MFA grace period** (days before enforcement)

#### Storage Management

View storage statistics:
- **Total documents:** Number of documents stored
- **Storage used:** Disk space consumed
- **Largest documents:** Top 10 by size

Actions:
- **Archive old documents** - Move to long-term storage
- **Delete failed uploads** - Clean up incomplete uploads
- **Export document list** - Download CSV of all documents

### Audit Logs

Track system activity:

1. Go to **Admin** → **Audit Logs**
2. View logs by:
   - User activity (logins, uploads, deletions)
   - System events (errors, configuration changes)
   - Security events (failed logins, permission changes)

3. Filter by:
   - Date range
   - User
   - Event type
   - Severity (Info, Warning, Error)

4. **Export** logs for compliance or analysis

---

## Best Practices

### For Document Processing

1. **Use consistent naming** - Name documents clearly (e.g., "Invoice_ACME_2026-04-29.pdf")
2. **Scan at high quality** - Use 300 DPI minimum for best OCR results
3. **Keep originals** - Don't delete source documents for 90 days
4. **Review extracted data** - Spot-check automated extraction for accuracy
5. **Tag documents** - Use document types consistently

### For Schemas

1. **Start with common documents** - Build schemas for high-volume types first
2. **Test extensively** - Use 10-20 sample documents before production
3. **Iterate based on results** - Refine aliases and patterns as needed
4. **Document special cases** - Note exceptions and edge cases
5. **Version control** - Keep notes on schema changes

### For Rules

1. **One rule, one purpose** - Keep rules focused and simple
2. **Test before activating** - Always test with sample data
3. **Use descriptive names** - Make rule purpose clear
4. **Set appropriate priorities** - Higher priority for critical validation
5. **Review regularly** - Check rule performance monthly

### For Workflows

1. **Map on paper first** - Draw the workflow before building
2. **Limit complexity** - Aim for 5-10 steps maximum
3. **Add timeouts** - Prevent workflows from stalling
4. **Monitor SLAs** - Track if workflows meet time requirements
5. **Get user feedback** - Ask reviewers for improvement suggestions

### For Security

1. **Change default passwords** - Immediately on first login
2. **Use strong passwords** - 12+ characters, mixed case, numbers, symbols
3. **Enable MFA** - Always use two-factor authentication
4. **Don't share accounts** - Each person gets their own login
5. **Report suspicious activity** - Alert admin of unusual behavior
6. **Log out when done** - Especially on shared computers

---

## FAQ

### General Questions

**Q: How long does OCR processing take?**  
A: Most documents process in 30-60 seconds. Large PDFs (50+ pages) may take 2-3 minutes.

**Q: What if the OCR text is incorrect?**  
A: Try reprocessing with higher DPI or different language settings. For poor quality scans, rescan the original at higher resolution.

**Q: Can I edit extracted data?**  
A: Yes, click on any field in the Extracted Data tab and edit it. Changes are saved immediately.

**Q: Is my data secure?**  
A: Yes, all document files are encrypted before storage (AES-256-GCM). The database enforces column-level encryption. Multi-factor authentication is required. Every action is logged to an immutable audit trail.

**Q: Can I bulk upload documents?**  
A: Yes, select multiple files when uploading. All files will queue and process automatically.

**Q: How do I know when processing is complete?**  
A: You'll receive a notification, and the document status will change to "Completed" in your dashboard.

### Schema Questions

**Q: How many fields can a schema have?**  
A: No limit, but we recommend 10-15 fields per schema for best performance.

**Q: Can I use the same schema for multiple document types?**  
A: Yes, if the document structure is similar (e.g., "Invoice" schema for vendor invoices and customer invoices).

**Q: What if a field isn't being extracted?**  
A: Add more aliases or adjust the extraction pattern. Test with different sample documents.

**Q: Can I export/import schemas?**  
A: Yes, use the Import/Export feature in the Schemas page.

### Rule Questions

**Q: How many rules can I create?**  
A: Unlimited, but more than 50 rules per document type may impact performance.

**Q: Do rules run automatically?**  
A: Yes, rules run automatically after document extraction is complete.

**Q: Can rules modify extracted data?**  
A: Yes, use the "Set Field Value" action to change field values.

**Q: What happens if multiple rules match?**  
A: Depends on the execution mode. In "All Matching" mode, all rules run in priority order.

### Workflow Questions

**Q: Can I pause and resume a workflow?**  
A: Yes, workflows pause at Manual Review nodes and resume when the review is completed.

**Q: How long can a workflow take?**  
A: Workflows can run for days if there are manual review steps. Set timeout limits to prevent indefinite waiting.

**Q: Can I see the workflow history?**  
A: Yes, click on any workflow execution to see the complete trace of all steps.

**Q: Can workflows call external systems?**  
A: Yes, use webhook actions to integrate with other systems.

### Technical Questions

**Q: What browsers are supported?**  
A: Chrome, Firefox, Edge, Safari (latest versions recommended).

**Q: Can I access the system on mobile?**  
A: Yes, the interface is mobile-responsive, though desktop is recommended for complex tasks.

**Q: Is there an API?**  
A: Yes, RESTful API available for integrations. Contact your administrator for API documentation.

**Q: Can I integrate with my ERP system?**  
A: Yes, use workflows with webhook actions or contact IT for custom integration.

**Q: Where is my data stored?**  
A: On your organization's server (on-premise) or private cloud instance. Contact IT for specific details.

### Troubleshooting

**Q: I can't log in / My password isn't working**  
A: Contact your system administrator to reset your password.

**Q: My authenticator app isn't working**  
A: Ensure your device clock is synchronized. If still issues, contact admin to reset MFA.

**Q: A document is stuck at "Processing"**  
A: Wait 5 minutes, then refresh. If still stuck, contact support.

**Q: I accidentally deleted a document**  
A: Contact administrator immediately. Deletions may be recoverable within 24 hours.

**Q: The system is running slowly**  
A: Clear browser cache, close unused tabs, or contact IT if issue persists.

---

## Getting Help

### Support Resources

📧 **Email Support:** support@yourcompany.com  
☎️ **Phone Support:** 1-800-XXX-XXXX (M-F, 9am-5pm)  
💬 **Live Chat:** Available in the application (click the help icon)  
📚 **Knowledge Base:** https://help.yourcompany.com  

### Training

**New User Training:** Schedule with your manager  
**Advanced Features:** Monthly webinars (check calendar)  
**Video Tutorials:** Available in Help Center  

---

**Document Version:** 1.0  
**Last Updated:** April 29, 2026  
**Maintained By:** Business Operations Team
