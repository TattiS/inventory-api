# No self-registration; workers are created from the command line

The API has no public registration endpoint. Worker accounts are created only with the `npm run worker:create -- <username>` script, which runs on the server. An open `POST /auth/register` would give anyone on the network access to the inventory. Creating accounts through the API would need an admin role, and nobody needs roles yet.

## Decisions

- **Login identifier:** a username, not an email. Workers may not have a work email, and without password recovery an email adds nothing. Usernames are stored in lower case and are unique, so `Ivan` and `ivan` are the same worker.
- **Password rules:** at least 8 characters, no other complexity rules. The script asks for the password twice and does not echo it.
- **Roles:** none. Every signed-in worker has the same rights.

## Deferred

- Roles and permission checks.
- Changing a password, deactivating or deleting a worker.
