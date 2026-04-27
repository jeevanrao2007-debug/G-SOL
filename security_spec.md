# Security Specification - ARIA Crisis Coordination

## Data Invariants
1. A **Need** must have a valid status and urgency level between 1 and 10.
2. An **Assignment** must link a priority Need to an available Volunteer.
3. **EventLogs** are immutable once written.
4. Only authenticated Regional Coordinators can modify core database state.

## The "Dirty Dozen" Payloads (Attack Vectors)
1. **Identity Spoofing**: Attempt to create a Need with someone else's UID as reporter.
2. **Resource Poisoning**: Injection of 1MB string into a Need description.
3. **Status Shortcutting**: Directly updating a Need's status to 'resolved' without an assignment.
4. **Privilege Escalation**: User trying to mark themselves as a system 'admin' in a profile doc.
5. **Orphaned Assignment**: Creating an assignment for a non-existent Need ID.
6. **Timeline Tampering**: Writing an EventLog with a past or future timestamp.
7. **Cross-Tenant Leak**: Attempting to read Needs from a different coordination node.
8. **Load Manipulation**: Manually setting a Volunteer's assignment count to 0 to bypass load balancing.
9. **Malicious ID**: Creating a document with '#' or '.' in the ID to break system routes.
10. **Terminal State Update**: Modifying a Need after it has been 'resolved'.
11. **PII Scraping**: Blanket read of all volunteer phone numbers/emails.
12. **Denial of Wallet**: Recursive list query designed to trigger 50,000 document reads.

## Test Runner
Verified by `firestore.rules.test.ts` (Phase 4).
