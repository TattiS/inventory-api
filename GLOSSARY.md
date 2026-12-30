# Inventory

An API for managing the inventory of a small shop. Only workers who have signed in can use it.

## Language

### Access

**Worker**:
A person who manages the inventory and has an account in the API.
_Avoid_: User, employee, staff, warehouse worker

**Session**:
A period of signed-in access for one worker on one device. It starts at login and ends at logout or when it expires.
_Avoid_: Login (as a noun)

**Session token**:
A secret string that the API gives to a worker at login. The worker sends it with every request to prove which session the request belongs to.
_Avoid_: Access token, API key, JWT

### Stock

**Product**:
A kind of thing that the shop keeps in its warehouse, identified by its SKU and counted in one unit.
_Avoid_: Item, goods, article

**SKU**:
The code that workers give to a product to tell it apart from all others. Letter case does not matter.
_Avoid_: Article, article number, product code

**Unit**:
The measure in which the quantity of a product is counted, such as pieces or kilograms.
_Avoid_: Measure, UoM

**Movement**:
A permanent record that a quantity of one product entered or left the warehouse, made by one worker. It is either a receipt or a write-off.
_Avoid_: Transaction, operation, stock change

**Receipt**:
A movement that brings a quantity of a product into the warehouse.
_Avoid_: Delivery, purchase, income

**Write-off**:
A movement that takes a quantity of a product out of the warehouse for any reason, including a sale, not only loss or damage.
_Avoid_: Expense, issue, shipment

**Stock level**:
The quantity of a product that is in the warehouse now. It is never negative.
_Avoid_: Balance, remainder, stock (as a quantity)
