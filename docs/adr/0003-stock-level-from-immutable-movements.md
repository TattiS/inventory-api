# Stock level is the sum of immutable movements

The stock level of a product is not stored. The API calculates it as the sum of the product's receipts minus the sum of its write-offs. Movements are never edited or deleted. We chose this because a stored number can drift away from the history, and because the history must reliably show who recorded what. The cost is a sum on every read, which is acceptable for a small shop with an index on the product.

## Decisions

- **Corrections:** a worker corrects a mistake with an opposite movement and explains it in the note. There is no separate adjustment type.
- **Never negative:** the stock check and the insert of a write-off run in one transaction that takes the write lock at its start (`BEGIN IMMEDIATE`), so two concurrent write-offs cannot both pass the check. A write-off larger than the stock level is rejected as a whole.
- **Time:** the server sets the time of a movement. Backdating is not possible, because it could make the stock level negative at a moment in the past.
- **Quantities:** stored as an integer number of thousandths (1.5 kg is `1500`) and shown in the API as a normal number (`1.5`). Floating-point sums have rounding errors (0.1 + 0.2 ≠ 0.3), which could reject a write-off of the exact stock level.
- **Unit is fixed after the first movement:** changing it later would change the meaning of every recorded quantity.
- **No product deletion:** it would destroy the product's history.

## Considered options

- **A stored stock level, updated with each movement:** rejected. It makes reads faster, but it can disagree with the history. Reconsider if the sums become slow.
- **Editable movements:** rejected. The history would no longer show what was really recorded and by whom.

## Known risks

- A client that repeats a request after a network failure records the movement twice. There is no idempotency key. The duplicate is visible in the history and can be corrected with an opposite movement.

## Deferred

- Several warehouses and transfers between them.
- Delivery documents that group movements of several products.
- Archiving products.
- A reorder point: a minimum stock level below which a product is marked for reordering.
