# SMART BILL BOOK — Firestore Security Specification

## 1. Data Invariants
1. **Strict Tenant Isolation**: Every shop and every subcollection document (`categories`, `products`, `customers`, `suppliers`, `invoices`, `purchases`, `payments`, `expenses`, `stockTransactions`, `returns`, `ledger`, `auditLogs`) is scoped under `/users/{userId}/shops/{shopId}` and carries `ownerId == userId` and `shopId == shopId`. One shop owner can never read, list, create, update, or delete another owner's data.
2. **Master Gate Parent Existence**: No subcollection record can be read (`get`), created, updated, or deleted unless the parent shop `/users/{userId}/shops/{shopId}` exists.
3. **Verified Identity**: All authenticated writes require `request.auth != null && request.auth.uid == userId && request.auth.token.email_verified == true`.
4. **Immutable Audit & Stock Trails**: `stockTransactions` and `auditLogs` are append-only (`allow update, delete: if false`).
5. **Terminal Invoice & Purchase Locking**: Once an `invoice` or `purchase` transitions to `status == 'cancelled'`, no subsequent edits are permitted.
6. **Temporal Integrity**: `createdAt` must equal `request.time` on creation and remain immutable on updates; `updatedAt` must equal `request.time` on creation and update.
7. **Strict Schema & Size Guards**: Every string field enforces an explicit `.size()` ceiling; arrays (`items`) enforce `.size() <= 100` with element-type checking; shadow keys are rejected via `hasAll`/`hasOnly` on create and `affectedKeys().hasOnly(...)` on update.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Cross-Tenant Read**: User B attempts `get` on `/users/userA/shops/shop1/invoices/inv1`.
2. **Cross-Tenant List Scraping**: User B attempts `list` on `/users/userA/shops/shop1/customers`.
3. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts `create` on `/users/userA/shops/shop1`.
4. **Identity Spoofing**: User A attempts `create` on `/users/userA/shops/shop1/products/p1` with `ownerId: "userB"`.
5. **Orphaned Record Injection**: User A attempts `create` on `/users/userA/shops/nonexistentShop/products/p1`.
6. **Path ID Poisoning**: User A attempts `create` with a 200-char or regex-breaking ID `../admin!@#`.
7. **Shadow Field Injection**: User A adds an undeclared ghost field `isAdmin: true` on `create` or `update`.
8. **Value/Type Poisoning on Update**: User A updates `sellingPrice` on a product to a string `"9999"` or a 500KB string in `name`.
9. **Cancelled Invoice Tampering (Terminal Lock Bypass)**: User A attempts to update `grandTotal` or re-activate an invoice whose existing `status == 'cancelled'`.
10. **Audit Log Tampering**: User A attempts `update` or `delete` on `/users/userA/shops/shop1/auditLogs/log1`.
11. **Backdated Server Timestamp Spoofing**: User A supplies a forged `createdAt` timestamp instead of `request.time`.
12. **Unbounded Array Exhaustion**: User A creates an invoice with `items` containing 101 elements or a non-map first element.
