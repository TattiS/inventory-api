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
