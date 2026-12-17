# Security Specification — PS99Flip Firestore Rules

## 1. Data Invariants
- Users cannot self-assign `rank: 'Owner'`, `level != 0`, or arbitrary initial `gems > 0` on profile creation (unless `isAdmin()`).
- Users cannot read or list another user's `/users/{uid}` document or `/transactions/{txId}` history.
- Trade requests in `/trades/{tradeId}` must be created with `status == 'pending'` and `uid == request.auth.uid`; only `isAdmin()` can transition a trade to `in_trade` or `completed` or modify another user's `inventory`/`gems`.
- Chat messages in `/chat/{msgId}` cannot forge `isOwner: true` or `isAnnouncement: true` unless `isAdmin()`.
- Completed Dice Duel rooms (`status == 'completed'`) are locked against further non-admin mutations, and `mode` cannot be altered after creation.
- Only the winning participant of a completed match can create a single `claimed: false` `/taxDrops/{dropId}` record referencing an existing completed match; only `isAdmin()` (`littlechimp_og` / `nadirgamer119@gmail.com`) can read, list, claim, or reconcile `/taxDrops` and read/write `/taxTreasury/main`.
- All `createdAt` / `updatedAt` timestamps must match `request.time`.

## 2. Dirty Dozen Attack Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read on `/users/{uid}` -> DENIED.
2. Unverified email user (`email_verified: false`) attempting write on `/chat/{msgId}` -> DENIED.
3. Regular user creating `/users/{uid}` with `rank: "Owner"` or `gems: 999999999` -> DENIED.
4. Regular user updating their own `/users/{uid}` to add `rank: "Owner"` -> DENIED.
5. Regular user listing `/trades` without `uid == request.auth.uid` filter -> DENIED.
6. Regular user updating `/trades/{tradeId}` `status` to `"completed"` -> DENIED.
7. Regular user creating `/chat/{msgId}` with `isOwner: true` or `isAnnouncement: true` -> DENIED.
8. Regular user posting `/chat/{msgId}` with `text` > 200 chars -> DENIED.
9. Regular user creating `/promoCodes/FREE` -> DENIED.
10. Regular user updating `/siteConfig/main` -> DENIED.
11. Regular user reading or writing `/taxTreasury/main` or listing `/taxDrops` -> DENIED.
12. Regular user creating a `/taxDrops/{dropId}` referencing a non-existent or uncompleted match, or updating `/rooms/{roomId}` after `status` is `"completed"` -> DENIED.
