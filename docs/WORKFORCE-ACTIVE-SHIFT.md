# Synthetic workforce: exclusive online check-in

This pilot-only guard prevents a worker from starting an online attendance sequence while any other project's latest raw event is check-in, break-start or break-end. It checks within the same immediate database transaction that redeems the valid, single-use QR and appends the event. A blocked attempt does not consume the QR or create a record, and the error does not identify the other project. Retrying an already recorded request still returns the original record.

Offline evidence is never discarded or rejected on account of another project being open. Check-out and break transitions remain available in an existing sequence. If independently reviewed completed gross intervals overlap, both stay excluded from verified hours and reconciliation under the existing conflict rule.

A completed raw check-out clears the guard regardless of review status; an unclosed raw sequence remains open even if its check-in review is rejected. A review changes the evidentiary conclusion, not the raw event sequence. The worker must complete the existing sequence (including any required break-end) and the independent reviewer records the actual verification/correction or rejection. Where allocation was removed before closure, a manager may restore the synthetic allocation temporarily to permit closure, then revoke it again. Do not invent a check-out or delete evidence to clear a lock. Unresolved closures require supervisor/manager review and remain a conservative pilot limitation; do not activate for real workforce or payroll.

This is not payment authorisation, continuous tracking, or verification of physical presence. Real-person privacy, retention and operational acceptance remain separately gated.
